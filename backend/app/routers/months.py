import calendar
from bisect import bisect_left, bisect_right
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from itertools import accumulate
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, case, func, or_, tuple_
from sqlalchemy.orm import Session, joinedload, noload, selectinload
from app.database import get_db
from app.models import CardSubscription, Category, InstallmentItem, InstallmentPurchase, Invoice, InvoiceItem, CreditCard, MonthlyBalance, Receivable, Transaction, User, Wallet, WalletAdjustment, WalletTransfer
from app.schemas.months import (
    CategoryBreakdownOut,
    CategoryExpenseOut,
    MonthCardSummaryOut,
    DayWalletsOut,
    MonthDayOut,
    MonthPlannedReceivableOut,
    MonthResponse,
    MonthSummaryOut,
    OpeningBalancePayload,
    ProjectionInvoiceOut,
    ProjectionReceivableOut,
)
from app.security import get_current_user
from app.services.dates import app_today
from app.services.daily_wallets import build_day_wallets
from app.services.invoices import card_payment_date, invoice_payment_date, refresh_open_payment_dates
from app.services.subscriptions import apply_subscription_projections
from app.services.wallets import money, wallet_balances_as_of

router = APIRouter(prefix="/api/months", tags=["months"])

MONTH_NAMES = {
    1: "Janeiro",
    2: "Fevereiro",
    3: "Março",
    4: "Abril",
    5: "Maio",
    6: "Junho",
    7: "Julho",
    8: "Agosto",
    9: "Setembro",
    10: "Outubro",
    11: "Novembro",
    12: "Dezembro",
}


def _to_decimal(value) -> Decimal:
    if value is None:
        return Decimal("0.00")
    return Decimal(str(value))


def _visible_transactions(query, db: Session, user_id: int):
    """Keep legacy unassigned transactions and ignore archived wallets."""
    active_wallet_ids = db.query(Wallet.id).filter(Wallet.user_id == user_id, Wallet.active.is_(True))
    return query.filter(or_(Transaction.wallet_id.is_(None), Transaction.wallet_id.in_(active_wallet_ids)))


def _shift_date(value: date, months: int) -> date:
    index = value.year * 12 + value.month - 1 + months
    year, month = index // 12, index % 12 + 1
    return date(year, month, min(value.day, calendar.monthrange(year, month)[1]))


def _month_bounds(year: int, month: int):
    if month < 1 or month > 12:
        raise HTTPException(status_code=400, detail="Invalid month")
    last_day = calendar.monthrange(year, month)[1]
    start = date(year, month, 1)
    end = date(year, month, last_day)
    return start, end, last_day


def _opening_balance(db: Session, start: date, user_id: int, *, wallets: list[Wallet] | None = None) -> Decimal:
    if wallets is None:
        wallets = db.query(Wallet).filter(Wallet.user_id == user_id, Wallet.active.is_(True)).all()
    if wallets:
        previous_day = start - timedelta(days=1)
        balances = wallet_balances_as_of(db, wallets, previous_day)
        return sum(
            (
                money(wallet.initial_balance)
                if wallet.tracking_started_on == start
                else balances.get(wallet.id, Decimal("0.00"))
                if wallet.tracking_started_on < start
                else Decimal("0.00")
                for wallet in wallets
            ),
            Decimal("0.00"),
        )
    anchor = (
        db.query(MonthlyBalance)
        .filter(
            MonthlyBalance.user_id == user_id,
            or_(
                MonthlyBalance.year < start.year,
                (MonthlyBalance.year == start.year) & (MonthlyBalance.month <= start.month),
            ),
        )
        .order_by(MonthlyBalance.year.desc(), MonthlyBalance.month.desc())
        .first()
    )
    if anchor and anchor.year == start.year and anchor.month == start.month:
        return _to_decimal(anchor.opening_balance)

    signed_amount = case(
        (Transaction.type == "income", Transaction.amount),
        (Transaction.type == "expense", -Transaction.amount),
        else_=0,
    )
    net_query = db.query(func.coalesce(func.sum(signed_amount), 0)).filter(
        Transaction.user_id == user_id,
        Transaction.date < start,
    )
    if anchor:
        net_query = net_query.filter(Transaction.date >= date(anchor.year, anchor.month, 1))
    net_since_anchor = _to_decimal(net_query.scalar())
    return (_to_decimal(anchor.opening_balance) if anchor else Decimal("0.00")) + net_since_anchor


def _wallet_balance_effects(db: Session, start: date, end: date, user_id: int) -> dict[date, Decimal]:
    """Non-transaction ledger changes that affect consolidated balance inside a month."""
    wallets = db.query(Wallet).filter(Wallet.user_id == user_id, Wallet.active.is_(True)).all()
    effects, _ = _wallet_activity(db, wallets, start, end, user_id)
    for wallet in wallets:
        if start < wallet.tracking_started_on <= end:
            effects[wallet.tracking_started_on] += money(wallet.initial_balance)
    return effects


def _wallet_activity(
    db: Session,
    wallets: list[Wallet],
    start: date,
    end: date,
    user_id: int,
) -> tuple[defaultdict[date, Decimal], defaultdict[date, Decimal]]:
    effects: defaultdict[date, Decimal] = defaultdict(Decimal)
    other_transfers: defaultdict[date, Decimal] = defaultdict(Decimal)
    if not wallets:
        return effects, other_transfers

    tracking_started = {wallet.id: wallet.tracking_started_on for wallet in wallets}
    for row in db.query(WalletAdjustment.date, WalletAdjustment.amount, WalletAdjustment.wallet_id).filter(
        WalletAdjustment.wallet_id.in_(tracking_started),
        WalletAdjustment.date >= start,
        WalletAdjustment.date <= end,
    ).all():
        if row.date >= tracking_started[row.wallet_id]:
            effects[row.date] += money(row.amount)
    transfers = db.query(
        WalletTransfer.date,
        WalletTransfer.amount,
        WalletTransfer.user_id,
        WalletTransfer.source_wallet_id,
        WalletTransfer.destination_wallet_id,
    ).filter(
        WalletTransfer.date >= start,
        WalletTransfer.date <= end,
        or_(
            WalletTransfer.source_wallet_id.in_(tracking_started),
            WalletTransfer.destination_wallet_id.in_(tracking_started),
        ),
    ).all()
    for row in transfers:
        source = tracking_started.get(row.source_wallet_id)
        destination = tracking_started.get(row.destination_wallet_id)
        source_counts = source is not None and row.date >= source
        destination_counts = destination is not None and row.date >= destination
        if source_counts == destination_counts:
            continue
        # Opening balances follow wallet IDs. Monthly movements also check the transfer owner.
        ledger = effects if row.user_id == user_id else other_transfers
        ledger[row.date] += money(row.amount) if destination_counts else -money(row.amount)
    return effects, other_transfers


def _remaining_amount(receivable: Receivable) -> Decimal:
    return max(_to_decimal(receivable.total_amount) - _to_decimal(receivable.received_amount) - _to_decimal(receivable.discount_amount), Decimal("0.00"))


def _planned_receivable_out(receivable: Receivable) -> MonthPlannedReceivableOut:
    return MonthPlannedReceivableOut(
        id=receivable.id,
        person_name=receivable.person_name or "",
        description=receivable.description,
        remaining_amount=_remaining_amount(receivable),
        total_amount=_to_decimal(receivable.total_amount),
        status=receivable.status,
        due_date=receivable.due_date,
        series_installment_number=receivable.series_installment_number,
        series_installment_count=receivable.series_installment_count,
    )


def _open_receivables_by_due_date(db: Session, start: date, end: date, user_id: int) -> dict[date, list[Receivable]]:
    receivables = (
        db.query(Receivable)
        .options(selectinload(Receivable.person))
        .filter(
            Receivable.user_id == user_id,
            Receivable.due_date >= start,
            Receivable.due_date <= end,
            Receivable.status != "paid",
        )
        .order_by(Receivable.due_date, Receivable.id)
        .all()
    )
    by_date: dict[date, list[Receivable]] = {}
    for receivable in receivables:
        if _remaining_amount(receivable) <= 0:
            continue
        by_date.setdefault(receivable.due_date, []).append(receivable)
    return by_date


def _prior_planned_receivables_total(db: Session, start: date, user_id: int) -> Decimal:
    """Unpaid remaining amounts due before this month, carried into opening projection."""
    receivables = (
        db.query(Receivable)
        .filter(
            Receivable.user_id == user_id,
            Receivable.due_date < start,
            Receivable.status != "paid",
        )
        .all()
    )
    return sum(
        (_remaining_amount(item) for item in receivables if _remaining_amount(item) > 0),
        Decimal("0.00"),
    )


def _projection_planned_total(
    in_month_total: Decimal,
    prior_total: Decimal,
    end: date,
    current_date: date,
) -> Decimal:
    if end < current_date:
        return Decimal("0.00")
    return in_month_total + prior_total


def _open_receivable_remainings(db: Session, user_id: int) -> list[tuple[date, Decimal]]:
    rows = (
        db.query(Receivable.due_date, Receivable.total_amount, Receivable.received_amount, Receivable.discount_amount)
        .filter(Receivable.user_id == user_id, Receivable.status != "paid")
        .all()
    )
    remainings: list[tuple[date, Decimal]] = []
    for due_date, total_amount, received_amount, discount_amount in rows:
        remaining = max(_to_decimal(total_amount) - _to_decimal(received_amount) - _to_decimal(discount_amount), Decimal("0.00"))
        if remaining > 0:
            remainings.append((due_date, remaining))
    return remainings


def _card_planned_amounts(
    remainings: list[tuple[date, Decimal]],
    year: int,
    month: int,
    current_date: date,
) -> tuple[Decimal, Decimal]:
    """Prior unpaid carry and this month's open receivables. Both are zero after the month ends."""
    start, end, _ = _month_bounds(year, month)
    if end < current_date:
        return Decimal("0.00"), Decimal("0.00")
    prior = Decimal("0.00")
    in_month = Decimal("0.00")
    for due_date, remaining in remainings:
        if due_date < start:
            prior += remaining
        elif due_date <= end:
            in_month += remaining
    return prior, in_month


def _card_invoice_projection_totals(
    db: Session,
    user_id: int,
    periods: list[tuple[int, int]],
    current_date: date,
) -> dict[tuple[int, int], Decimal]:
    """Return the cumulative invoice forecast used by the monthly summary for each card period."""
    totals = {period: Decimal("0.00") for period in periods}
    active_periods = [
        period
        for period in periods
        if _month_bounds(*period)[1] >= current_date
    ]
    if not active_periods:
        return totals

    has_subscriptions = db.query(CardSubscription.id).filter(
        CardSubscription.user_id == user_id,
        CardSubscription.active.is_(True),
    ).first()
    if not has_subscriptions:
        return totals

    invoices = (
        db.query(Invoice)
        .options(selectinload(Invoice.card))
        .filter(Invoice.user_id == user_id, Invoice.paid.is_(False))
        .all()
    )
    presented = apply_subscription_projections(
        db,
        user_id,
        invoices,
        include_virtual=True,
        today=current_date,
    )
    projected_payments: list[tuple[date, Decimal]] = []
    for invoice in presented:
        if getattr(invoice, "paid", False):
            continue
        projected_amount = _to_decimal(getattr(invoice, "projected_amount", 0))
        if projected_amount <= 0:
            continue
        payment_date = getattr(invoice, "planned_payment_date", None) or getattr(invoice, "payment_date", None)
        if payment_date is None:
            payment_date = card_payment_date(invoice.due_date, getattr(invoice, "card", None))
        projected_payments.append((payment_date, projected_amount))

    for period in active_periods:
        end = _month_bounds(*period)[1]
        totals[period] = sum(
            (amount for payment_date, amount in projected_payments if payment_date <= end),
            Decimal("0.00"),
        )
    return totals


def _apply_card_closing_projections(
    db: Session,
    user_id: int,
    summaries: list[MonthCardSummaryOut],
    current_date: date,
) -> list[MonthCardSummaryOut]:
    invoice_totals = _card_invoice_projection_totals(
        db,
        user_id,
        [(item.year, item.month) for item in summaries],
        current_date,
    )
    for item in summaries:
        invoice_total = invoice_totals[(item.year, item.month)]
        item.open_invoices_projected_total = invoice_total
        item.projected_closing = item.closing_balance + item.planned_receivables_total - invoice_total
    return summaries


def _transaction_link_options(include_links: bool):
    if include_links:
        return (
            selectinload(Transaction.linked_expense_transaction).selectinload(Transaction.categories),
            selectinload(Transaction.linked_expense_invoice_item).selectinload(InvoiceItem.categories),
            selectinload(Transaction.linked_expense_invoice_item).selectinload(InvoiceItem.invoice).selectinload(Invoice.card),
            selectinload(Transaction.linked_expense_installment_item).selectinload(InstallmentItem.purchase).selectinload(InstallmentPurchase.categories),
            selectinload(Transaction.linked_expense_installment_item).selectinload(InstallmentItem.invoice).selectinload(Invoice.card),
        )
    return (
        noload(Transaction.linked_expense_transaction),
        noload(Transaction.linked_expense_invoice_item),
        noload(Transaction.linked_expense_installment_item),
    )


def _build_month_data(db: Session, year: int, month: int, user_id: int, *, include_links: bool = True) -> MonthResponse:
    start, end, last_day = _month_bounds(year, month)
    transactions = _visible_transactions(
        db.query(Transaction)
        .options(
            selectinload(Transaction.wallet),
            selectinload(Transaction.category),
            selectinload(Transaction.categories),
            *_transaction_link_options(include_links),
        )
        .filter(
            Transaction.user_id == user_id,
            Transaction.date >= start,
            Transaction.date <= end,
        ),
        db,
        user_id,
    ).order_by(Transaction.date, Transaction.id).all()

    opening_balance = _opening_balance(db, start, user_id)
    prior_planned_receivables_total = _prior_planned_receivables_total(db, start, user_id)
    balance_effects = _wallet_balance_effects(db, start, end, user_id)
    planned_by_date = _open_receivables_by_due_date(db, start, end, user_id)

    by_date: dict[date, list[Transaction]] = {}
    for tx in transactions:
        by_date.setdefault(tx.date, []).append(tx)

    balance = opening_balance
    cumulative_planned = prior_planned_receivables_total
    total_income = Decimal("0.00")
    total_expenses = Decimal("0.00")
    days: list[MonthDayOut] = []
    today = app_today()

    for day in range(1, last_day + 1):
        current_date = date(year, month, day)
        day_transactions = [
            tx
            for tx in by_date.get(current_date, [])
            if tx.invoice_id is None or Decimal(str(tx.amount or 0)) != 0
        ]
        day_planned = [_planned_receivable_out(item) for item in planned_by_date.get(current_date, [])]
        income = sum(
            (tx.amount for tx in day_transactions if tx.type == "income"),
            Decimal("0.00"),
        )
        expenses = sum(
            (tx.amount for tx in day_transactions if tx.type == "expense"),
            Decimal("0.00"),
        )
        balance = balance + balance_effects.get(current_date, Decimal("0.00")) + income - expenses
        cumulative_planned += sum((item.remaining_amount for item in day_planned), Decimal("0.00"))
        total_income += income
        total_expenses += expenses
        notes = "; ".join([tx.description for tx in day_transactions if tx.description])
        has_future = any(
            tx.is_future and tx.date > today for tx in day_transactions
        ) or (bool(day_planned) and current_date > today)

        days.append(
            MonthDayOut(
                date=current_date,
                expenses=expenses,
                income=income,
                balance=balance,
                projected_balance=balance + cumulative_planned,
                notes=notes or None,
                has_future=has_future,
                transactions=day_transactions,
                planned_receivables=day_planned,
            )
        )

    return MonthResponse(
        year=year,
        month=month,
        opening_balance=opening_balance,
        opening_balance_projected=opening_balance + prior_planned_receivables_total,
        prior_planned_receivables_total=prior_planned_receivables_total,
        closing_balance=balance,
        total_expenses=total_expenses,
        total_income=total_income,
        days=days,
    )


def _projected_receivables(db: Session, user_id: int, end: date) -> list[ProjectionReceivableOut]:
    receivables = (
        db.query(Receivable)
        .options(joinedload(Receivable.person))
        .filter(
            Receivable.user_id == user_id,
            Receivable.due_date <= end,
            Receivable.status != "paid",
        )
        .order_by(Receivable.due_date, Receivable.id)
        .all()
    )
    return [
        ProjectionReceivableOut(
            origin=item.person_name or "",
            description=item.description,
            amount=_remaining_amount(item),
            due_date=item.due_date,
        )
        for item in receivables
        if _remaining_amount(item) > 0
    ]



def _projected_invoices(db: Session, user_id: int, current_date: date) -> list[ProjectionInvoiceOut]:
    invoices = (
        db.query(Invoice)
        .options(selectinload(Invoice.card))
        .filter(Invoice.user_id == user_id, Invoice.paid.is_(False))
        .all()
    )
    presented = apply_subscription_projections(
        db,
        user_id,
        invoices,
        include_virtual=True,
        today=current_date,
    )
    invoice_rows: list[ProjectionInvoiceOut] = []
    for invoice in presented:
        if getattr(invoice, "paid", False):
            continue
        difference = _to_decimal(getattr(invoice, "projected_amount", 0))
        if difference <= 0:
            continue
        payment_date = getattr(invoice, "planned_payment_date", None) or getattr(invoice, "payment_date", None)
        if payment_date is None:
            payment_date = card_payment_date(invoice.due_date, getattr(invoice, "card", None))
        current_total = _to_decimal(invoice.total_amount)
        invoice_rows.append(
            ProjectionInvoiceOut(
                card_name=invoice.name,
                current_total=current_total,
                projected_total=current_total + difference,
                difference=difference,
                payment_date=payment_date,
            )
        )
    invoice_rows.sort(key=lambda item: (item.payment_date, item.card_name))
    return invoice_rows


def _projection_details(
    db: Session,
    user_id: int,
    year: int,
    month: int,
    current_date: date,
) -> tuple[list[ProjectionReceivableOut], list[ProjectionInvoiceOut], Decimal]:
    """Open receivables and the unpaid invoice forecast that still change this month's closing."""
    _, end, _ = _month_bounds(year, month)
    if end < current_date:
        return [], [], Decimal("0.00")
    receivable_rows = _projected_receivables(db, user_id, end)
    invoice_rows = [item for item in _projected_invoices(db, user_id, current_date) if item.payment_date <= end]
    return receivable_rows, invoice_rows, sum((item.difference for item in invoice_rows), Decimal("0.00"))


def _summarize_month_data(data: MonthResponse, today: date | None = None, db: Session | None = None, user_id: int | None = None) -> MonthSummaryOut:
    current_date = today or app_today()
    start, end, _ = _month_bounds(data.year, data.month)
    prior_planned_receivables_total = _to_decimal(data.prior_planned_receivables_total)

    if end < current_date:
        current_balance = data.closing_balance
        future_net = Decimal("0.00")
        in_month_planned = Decimal("0.00")
    elif start > current_date:
        current_balance = data.opening_balance
        future_net = data.total_income - data.total_expenses
        in_month_planned = sum(
            (
                item.remaining_amount
                for day in data.days
                for item in day.planned_receivables
            ),
            Decimal("0.00"),
        )
    else:
        current_index = min(current_date.day, len(data.days)) - 1
        current_balance = data.days[current_index].balance if data.days else data.opening_balance
        future_net = sum(
            (day.income - day.expenses for day in data.days[current_index + 1 :]),
            Decimal("0.00"),
        )
        in_month_planned = sum(
            (
                item.remaining_amount
                for day in data.days
                for item in day.planned_receivables
            ),
            Decimal("0.00"),
        )

    planned_receivables_total = _projection_planned_total(
        in_month_planned, prior_planned_receivables_total, end, current_date
    )
    transactions_projected_closing = current_balance + future_net
    receivable_rows, invoice_rows, invoice_total = (
        _projection_details(db, user_id, data.year, data.month, current_date)
        if db is not None and user_id is not None
        else ([], [], Decimal("0.00"))
    )
    return MonthSummaryOut(
        year=data.year,
        month=data.month,
        total_expenses=data.total_expenses,
        total_income=data.total_income,
        difference=data.total_expenses - data.total_income,
        current_balance=current_balance,
        projected_closing=transactions_projected_closing + planned_receivables_total - invoice_total,
        future_net=future_net,
        planned_receivables_total=planned_receivables_total,
        prior_planned_receivables_total=prior_planned_receivables_total,
        transactions_projected_closing=transactions_projected_closing,
        open_invoices_projected_total=invoice_total,
        projection_receivables=receivable_rows,
        projection_invoices=invoice_rows,
    )


@dataclass
class _MonthlyActivity:
    income: Decimal = Decimal("0.00")
    expenses: Decimal = Decimal("0.00")
    realized_net: Decimal = Decimal("0.00")
    balance_effect: Decimal = Decimal("0.00")
    realized_balance_effect: Decimal = Decimal("0.00")
    opening_delta: Decimal = Decimal("0.00")

    def add_balance_effect(self, amount: Decimal, realized: bool) -> None:
        self.balance_effect += amount
        self.opening_delta += amount
        if realized:
            self.realized_balance_effect += amount


def _monthly_activity(
    db: Session,
    wallets: list[Wallet],
    start: date,
    end: date,
    user_id: int,
    today: date,
) -> defaultdict[tuple[int, int], _MonthlyActivity]:
    monthly: defaultdict[tuple[int, int], _MonthlyActivity] = defaultdict(_MonthlyActivity)
    tracking_started = {wallet.id: wallet.tracking_started_on for wallet in wallets}
    owner_filter = Transaction.user_id == user_id
    if wallets:
        owner_filter = or_(
            and_(owner_filter, Transaction.wallet_id.is_(None)),
            Transaction.wallet_id.in_(tracking_started),
        )
    transactions = (
        db.query(
            Transaction.date,
            Transaction.type,
            Transaction.wallet_id,
            Transaction.user_id,
            func.sum(Transaction.amount).label("amount"),
        )
        .filter(owner_filter, Transaction.date.between(start, end))
        .group_by(Transaction.date, Transaction.type, Transaction.wallet_id, Transaction.user_id)
        .all()
    )
    for row in transactions:
        activity = monthly[row.date.year, row.date.month]
        is_income = row.type == "income"
        net = row.amount if is_income else -row.amount
        tracking_start = tracking_started.get(row.wallet_id)
        # Legacy opening balances include every owned transaction. Wallet-based
        # opening balances use only tracked activity in active wallets.
        if not wallets or (tracking_start is not None and row.date >= tracking_start):
            activity.opening_delta += net
        if row.user_id == user_id and (row.wallet_id is None or tracking_start is not None):
            if is_income:
                activity.income += row.amount
            else:
                activity.expenses += row.amount
            if row.date <= today:
                activity.realized_net += net

    balance_effects, other_transfers = _wallet_activity(db, wallets, start, end, user_id)
    for effect_date, amount in balance_effects.items():
        monthly[effect_date.year, effect_date.month].add_balance_effect(amount, effect_date <= today)
    for effect_date, amount in other_transfers.items():
        monthly[effect_date.year, effect_date.month].opening_delta += amount
    for wallet in wallets:
        tracking_start = wallet.tracking_started_on
        if start <= tracking_start <= end and tracking_start.day != 1:
            monthly[tracking_start.year, tracking_start.month].add_balance_effect(
                money(wallet.initial_balance), tracking_start <= today,
            )
    return monthly


def _build_month_summary_series(
    db: Session,
    first_month: date,
    last_month: date,
    user_id: int,
    *,
    today: date | None = None,
    include_projection_details: bool = True,
) -> list[MonthSummaryOut]:
    """Summarize a contiguous range whose endpoints are the first day of a month."""
    current_date = today or app_today()
    zero = Decimal("0.00")
    _, end, _ = _month_bounds(last_month.year, last_month.month)
    month_count = (last_month.year - first_month.year) * 12 + last_month.month - first_month.month + 1
    month_starts = [_shift_date(first_month, offset) for offset in range(month_count)]

    wallets = db.query(Wallet).filter(Wallet.user_id == user_id, Wallet.active.is_(True)).all()
    opening = _opening_balance(db, first_month, user_id, wallets=wallets)
    monthly = _monthly_activity(db, wallets, first_month, end, user_id, current_date)

    wallet_openings: defaultdict[date, Decimal] = defaultdict(Decimal)
    for wallet in wallets:
        if first_month < wallet.tracking_started_on <= end and wallet.tracking_started_on.day == 1:
            wallet_openings[wallet.tracking_started_on] += money(wallet.initial_balance)

    legacy_openings = {}
    if not wallets and month_count > 1:
        periods = [(start.year, start.month) for start in month_starts[1:]]
        legacy_openings = {
            (year, month): amount
            for year, month, amount in db.query(MonthlyBalance.year, MonthlyBalance.month, MonthlyBalance.opening_balance)
            .filter(MonthlyBalance.user_id == user_id, tuple_(MonthlyBalance.year, MonthlyBalance.month).in_(periods))
            .all()
        }

    receivables = _projected_receivables(db, user_id, end)
    due_dates = [item.due_date for item in receivables]
    receivable_totals = list(accumulate((item.amount for item in receivables), initial=zero))
    invoices = _projected_invoices(db, user_id, current_date) if end >= current_date else []
    payment_dates = [item.payment_date for item in invoices]
    invoice_totals = list(accumulate((item.difference for item in invoices), initial=zero))

    summaries = []
    for start in month_starts:
        year, month = start.year, start.month
        _, end, _ = _month_bounds(year, month)
        opening = legacy_openings.get((year, month), opening) + wallet_openings.get(start, zero)
        activity = monthly[year, month]
        total_net = activity.income - activity.expenses
        closing = opening + total_net + activity.balance_effect
        if end < current_date:
            current_balance = closing
        elif start > current_date:
            current_balance = opening
        else:
            current_balance = opening + activity.realized_net + activity.realized_balance_effect

        prior_total = receivable_totals[bisect_left(due_dates, start)]
        receivable_count = bisect_right(due_dates, end) if end >= current_date else 0
        invoice_count = bisect_right(payment_dates, end) if end >= current_date else 0
        planned_total = receivable_totals[receivable_count]
        invoice_total = invoice_totals[invoice_count]
        summaries.append(MonthSummaryOut(
            year=year,
            month=month,
            total_expenses=activity.expenses,
            total_income=activity.income,
            difference=activity.expenses - activity.income,
            current_balance=current_balance,
            projected_closing=closing + planned_total - invoice_total,
            future_net=closing - current_balance,
            planned_receivables_total=planned_total,
            prior_planned_receivables_total=prior_total,
            transactions_projected_closing=closing,
            open_invoices_projected_total=invoice_total,
            projection_receivables=receivables[:receivable_count] if include_projection_details else [],
            projection_invoices=invoices[:invoice_count] if include_projection_details else [],
        ))
        opening += activity.opening_delta
    return summaries


def _build_month_summary(
    db: Session,
    year: int,
    month: int,
    user_id: int,
    today: date | None = None,
) -> MonthSummaryOut:
    start, _, _ = _month_bounds(year, month)
    return _build_month_summary_series(db, start, start, user_id, today=today)[0]


@router.get("/summary-series", response_model=list[MonthSummaryOut])
def get_summary_series(
    year: int,
    month: int,
    count: int = Query(default=6, ge=1, le=12),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Summaries ending at year/month, oldest first."""
    anchor = year * 12 + (month - 1)
    last = date(anchor // 12, anchor % 12 + 1, 1)
    first = _shift_date(last, 1 - count)
    return _build_month_summary_series(db, first, last, current_user.id)


@router.get("/{year}/{month}/days/{day}/wallets", response_model=DayWalletsOut)
def get_day_wallets(
    year: int,
    month: int,
    day: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start, end, last_day = _month_bounds(year, month)
    if day < 1 or day > last_day:
        raise HTTPException(status_code=400, detail="Invalid day")
    target = date(year, month, day)
    if target < start or target > end:
        raise HTTPException(status_code=400, detail="Invalid day")
    return DayWalletsOut(**build_day_wallets(db, current_user.id, target))


@router.get("/{year}/{month}", response_model=MonthResponse)
def get_month(
    year: int,
    month: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    include_links: bool = True,
):
    if refresh_open_payment_dates(db, current_user.id):
        db.commit()
    return _build_month_data(db, year, month, current_user.id, include_links=include_links)


@router.get("/{year}/{month}/summary", response_model=MonthSummaryOut)
def get_month_summary(
    year: int,
    month: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _build_month_summary(db, year, month, current_user.id)


@router.get("/{year}/{month}/categories", response_model=CategoryBreakdownOut)
def get_category_breakdown(
    year: int,
    month: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    include_details: bool = False,
):
    start, end, _ = _month_bounds(year, month)
    totals: dict[int | None, Decimal] = {}
    expense_groups: dict[tuple[int, ...], Decimal] = {}
    expense_group_details: dict[tuple[int, ...], list[dict]] = {}
    income_totals: dict[int | None, Decimal] = {}
    income_groups: dict[tuple[int, ...], Decimal] = {}
    income_group_details: dict[tuple[int, ...], list[dict]] = {}
    categories = {
        category.id: category
        for category in db.query(Category).filter(Category.user_id == current_user.id).all()
    }

    def selected_category_ids(item) -> list[int]:
        selected_ids = list(dict.fromkeys(category.id for category in getattr(item, "categories", [])))
        if not selected_ids and getattr(item, "category_id", None) is not None:
            selected_ids = [item.category_id]
        return selected_ids

    def add_expense_amount(item, amount: Decimal, detail: dict | None = None) -> None:
        selected_ids = selected_category_ids(item)
        if not selected_ids:
            totals[None] = totals.get(None, Decimal("0.00")) + amount
            expense_groups[()] = expense_groups.get((), Decimal("0.00")) + amount
            if detail is not None:
                expense_group_details.setdefault((), []).append(detail)
            return
        for category_id in selected_ids:
            totals[category_id] = totals.get(category_id, Decimal("0.00")) + amount
        group_key = tuple(sorted(selected_ids))
        expense_groups[group_key] = expense_groups.get(group_key, Decimal("0.00")) + amount
        if detail is not None:
            expense_group_details.setdefault(group_key, []).append(detail)

    def add_income_amount(item, amount: Decimal, detail: dict | None = None) -> None:
        selected_ids = selected_category_ids(item)
        group_key = tuple(sorted(selected_ids))
        income_groups[group_key] = income_groups.get(group_key, Decimal("0.00")) + amount
        if detail is not None:
            income_group_details.setdefault(group_key, []).append(detail)

    def add_categorized_amount(target: dict[int | None, Decimal], item, amount: Decimal) -> None:
        selected_ids = selected_category_ids(item)
        if not selected_ids:
            target[None] = target.get(None, Decimal("0.00")) + amount
            return
        share = amount / Decimal(len(selected_ids))
        for category_id in selected_ids:
            target[category_id] = target.get(category_id, Decimal("0.00")) + share

    direct_transactions = _visible_transactions(
        db.query(Transaction)
        .options(selectinload(Transaction.categories))
        .filter(
            Transaction.user_id == current_user.id,
            Transaction.type == "expense",
            Transaction.invoice_id.is_(None),
            Transaction.date >= start,
            Transaction.date <= end,
        ),
        db,
        current_user.id,
    ).all()
    for transaction in direct_transactions:
        add_expense_amount(
            transaction,
            transaction.amount,
            {
                "source_type": "transaction",
                "source_id": transaction.id,
                "description": transaction.description or "Gasto sem descrição",
                "amount": transaction.amount,
                "date": transaction.date,
            } if include_details else None,
        )

    income_transactions = _visible_transactions(
        db.query(Transaction)
        .options(selectinload(Transaction.categories))
        .filter(
            Transaction.user_id == current_user.id,
            Transaction.type == "income",
            Transaction.date >= start,
            Transaction.date <= end,
        ),
        db,
        current_user.id,
    ).all()
    for transaction in income_transactions:
        add_categorized_amount(income_totals, transaction, transaction.amount)
        add_income_amount(
            transaction,
            transaction.amount,
            {
                "source_type": "transaction",
                "source_id": transaction.id,
                "description": transaction.description or "Renda sem descrição",
                "amount": transaction.amount,
                "date": transaction.date,
            } if include_details else None,
        )

    invoice_rows = (
        db.query(
            Invoice.id,
            Invoice.due_date,
            Invoice.planned_payment_date,
            CreditCard.name.label("invoice_name"),
            CreditCard.due_day,
            CreditCard.closing_day,
            CreditCard.payment_forecast_day,
            CreditCard.payment_forecast_kind,
        )
        .join(CreditCard, Invoice.credit_card_id == CreditCard.id)
        .filter(
            Invoice.user_id == current_user.id,
            or_(
                and_(Invoice.due_date >= _shift_date(start, -1), Invoice.due_date <= _shift_date(end, 1)),
                and_(Invoice.planned_payment_date >= start, Invoice.planned_payment_date <= end),
            ),
        )
        .all()
    )
    invoices_by_id = {row.id: row for row in invoice_rows}

    def invoice_control_date(row) -> date:
        if row.planned_payment_date:
            return row.planned_payment_date
        return invoice_payment_date(
            row.due_date,
            row.payment_forecast_day,
            row.payment_forecast_kind,
            due_day=row.due_day,
            closing_day=row.closing_day,
        )
    invoice_ids = list(invoices_by_id)
    if invoice_ids:
        invoice_items = (
            db.query(InvoiceItem)
            .options(selectinload(InvoiceItem.categories))
            .filter(InvoiceItem.invoice_id.in_(invoice_ids))
            .all()
        )
        for item in invoice_items:
            row = invoices_by_id[item.invoice_id]
            control_date = invoice_control_date(row)
            if control_date < start or control_date > end:
                continue
            add_expense_amount(
                item,
                item.amount,
                {
                    "source_type": "invoice_item",
                    "source_id": item.id,
                    "description": item.description,
                    "amount": item.amount,
                    "date": control_date,
                    "invoice_name": row.invoice_name,
                } if include_details else None,
            )

        installment_items = (
            db.query(InstallmentItem)
            .options(
                selectinload(InstallmentItem.purchase).selectinload(InstallmentPurchase.categories),
            )
            .filter(
                InstallmentItem.invoice_id.in_(invoice_ids),
                InstallmentItem.status != "canceled",
            )
            .all()
        )
        for item in installment_items:
            row = invoices_by_id[item.invoice_id]
            control_date = invoice_control_date(row)
            if control_date < start or control_date > end:
                continue
            add_expense_amount(
                item.purchase if item.purchase else item,
                item.amount,
                {
                    "source_type": "installment_item",
                    "source_id": item.id,
                    "description": item.purchase_description or item.description,
                    "amount": item.amount,
                    "date": control_date,
                    "invoice_name": row.invoice_name,
                    "installment_number": item.installment_number,
                    "installment_count": item.installment_count,
                } if include_details else None,
            )

    def build_items(source: dict[int | None, Decimal], total_override: Decimal | None = None):
        source_total = sum(source.values(), Decimal("0.00"))
        percentage_base = total_override if total_override is not None else source_total
        if percentage_base <= 0:
            percentage_base = Decimal("0.00")
        result = []
        for category_id, amount in source.items():
            if amount == 0:
                continue
            category = categories.get(category_id)
            percentage = (amount / percentage_base * Decimal("100")) if percentage_base else Decimal("0.00")
            result.append(
                CategoryExpenseOut(
                    category_id=category_id,
                    category_ids=[category_id] if category_id is not None else [],
                    name=category.name if category else "Sem categoria",
                    color=category.color if category else "#94A3B8",
                    amount=amount,
                    percentage=percentage.quantize(Decimal("0.01")),
                )
            )
        result.sort(key=lambda item: item.amount, reverse=True)
        return source_total, result

    def build_groups(source_groups, source_group_details):
        source_total = sum(source_groups.values(), Decimal("0.00"))
        percentage_base = source_total if source_total > 0 else Decimal("0.00")
        result = []
        for category_ids, amount in source_groups.items():
            if amount == 0:
                continue
            group_categories = sorted(
                (categories[category_id] for category_id in category_ids if category_id in categories),
                key=lambda category: category.name.lower(),
            )
            percentage = (amount / percentage_base * Decimal("100")) if percentage_base else Decimal("0.00")
            result.append(
                CategoryExpenseOut(
                    category_id=category_ids[0] if len(category_ids) == 1 else None,
                    category_ids=[category.id for category in group_categories],
                    name=" + ".join(category.name for category in group_categories) if group_categories else "Sem categoria",
                    color=group_categories[0].color if group_categories else "#94A3B8",
                    amount=amount,
                    percentage=percentage.quantize(Decimal("0.01")),
                    details=(
                        sorted(
                            source_group_details.get(category_ids, []),
                            key=lambda detail: (detail["date"], detail["source_id"]),
                            reverse=True,
                        )
                        if include_details
                        else []
                    ),
                )
            )
        result.sort(key=lambda item: item.amount, reverse=True)
        return source_total, result

    categorized_total, chart_result = build_groups(expense_groups, expense_group_details)
    _, result = build_items(totals, categorized_total)
    income_categorized_total, income_result = build_items(income_totals)
    income_total, income_chart_result = build_groups(income_groups, income_group_details)

    return CategoryBreakdownOut(
        total_expenses=categorized_total,
        categorized_total=categorized_total,
        items=result,
        chart_items=chart_result,
        total_income=income_total,
        income_categorized_total=income_categorized_total,
        income_items=income_result,
        income_chart_items=income_chart_result,
    )


@router.get("/summary", response_model=list[MonthCardSummaryOut])
def list_month_summaries(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_date = app_today()
    current_period = (current_date.year, current_date.month)
    receivable_remainings = _open_receivable_remainings(db, current_user.id)
    transaction_rows = (
        db.query(Transaction.date, Transaction.type, Transaction.amount, Transaction.wallet_id)
        .filter(Transaction.user_id == current_user.id)
        .order_by(Transaction.date, Transaction.id)
        .all()
    )
    ledger_rows = (
        db.query(MonthlyBalance, Wallet)
        .select_from(User)
        .outerjoin(MonthlyBalance, MonthlyBalance.user_id == User.id)
        .outerjoin(Wallet, Wallet.user_id == User.id)
        .filter(User.id == current_user.id)
        .all()
    )
    active_wallets = list({wallet.id: wallet for _, wallet in ledger_rows if wallet and wallet.active}.values())
    if active_wallets:
        active_wallet_ids = {wallet.id for wallet in active_wallets}
        wallets_by_id = {wallet.id: wallet for wallet in active_wallets}
        adjustment_rows = db.query(
            WalletAdjustment.date,
            WalletAdjustment.amount,
            WalletAdjustment.wallet_id,
        ).filter(WalletAdjustment.wallet_id.in_(active_wallet_ids)).all()
        transfer_rows = db.query(
            WalletTransfer.date,
            WalletTransfer.amount,
            WalletTransfer.source_wallet_id,
            WalletTransfer.destination_wallet_id,
        ).filter(
            WalletTransfer.user_id == current_user.id,
            or_(
                WalletTransfer.source_wallet_id.in_(active_wallet_ids),
                WalletTransfer.destination_wallet_id.in_(active_wallet_ids),
            ),
        ).all()
        periods = sorted({
            (activity_date.year, activity_date.month)
            for activity_date in (
                [row.date for row in transaction_rows]
                + [row.date for row in adjustment_rows]
                + [wallet.tracking_started_on for wallet in active_wallets]
            )
        })

        initial_by_date: dict[date, Decimal] = {}
        ledger_effects: dict[date, Decimal] = {}
        for wallet in active_wallets:
            amount = money(wallet.initial_balance)
            initial_by_date[wallet.tracking_started_on] = initial_by_date.get(wallet.tracking_started_on, Decimal("0.00")) + amount
            ledger_effects[wallet.tracking_started_on] = ledger_effects.get(wallet.tracking_started_on, Decimal("0.00")) + amount
        for row in transaction_rows:
            wallet = wallets_by_id.get(row.wallet_id)
            if not wallet or row.date < wallet.tracking_started_on:
                continue
            amount = money(row.amount) if row.type == "income" else -money(row.amount)
            ledger_effects[row.date] = ledger_effects.get(row.date, Decimal("0.00")) + amount
        for row in adjustment_rows:
            wallet = wallets_by_id[row.wallet_id]
            if row.date >= wallet.tracking_started_on:
                ledger_effects[row.date] = ledger_effects.get(row.date, Decimal("0.00")) + money(row.amount)
        for row in transfer_rows:
            source = wallets_by_id.get(row.source_wallet_id)
            destination = wallets_by_id.get(row.destination_wallet_id)
            if source and row.date >= source.tracking_started_on:
                ledger_effects[row.date] = ledger_effects.get(row.date, Decimal("0.00")) - money(row.amount)
            if destination and row.date >= destination.tracking_started_on:
                ledger_effects[row.date] = ledger_effects.get(row.date, Decimal("0.00")) + money(row.amount)

        ledger_dates = sorted(ledger_effects)
        cumulative_ledger = [Decimal("0.00")]
        for ledger_date in ledger_dates:
            cumulative_ledger.append(cumulative_ledger[-1] + ledger_effects[ledger_date])

        def opening_balance(period_start: date) -> Decimal:
            return cumulative_ledger[bisect_left(ledger_dates, period_start)] + initial_by_date.get(period_start, Decimal("0.00"))

        transaction_totals: dict[tuple[int, int], dict[str, Decimal | int]] = {}
        for row in transaction_rows:
            period = (row.date.year, row.date.month)
            totals = transaction_totals.setdefault(
                period,
                {"income": Decimal("0.00"), "expenses": Decimal("0.00"), "count": 0},
            )
            totals["count"] += 1
            totals["income" if row.type == "income" else "expenses"] += money(row.amount)

        summaries = []
        for row_year, row_month in reversed(periods):
            start, end, _ = _month_bounds(row_year, row_month)
            totals = transaction_totals.get(
                (row_year, row_month),
                {"income": Decimal("0.00"), "expenses": Decimal("0.00"), "count": 0},
            )
            opening = opening_balance(start)
            balance_effects: dict[date, Decimal] = {}
            for wallet in active_wallets:
                if start < wallet.tracking_started_on <= end:
                    balance_effects[wallet.tracking_started_on] = balance_effects.get(wallet.tracking_started_on, Decimal("0.00")) + money(wallet.initial_balance)
            for adjustment in adjustment_rows:
                if start <= adjustment.date <= end:
                    balance_effects[adjustment.date] = balance_effects.get(adjustment.date, Decimal("0.00")) + money(adjustment.amount)
            total_balance_effect = sum(balance_effects.values(), Decimal("0.00"))
            total_income = totals["income"]
            total_expenses = totals["expenses"]
            closing = opening + total_balance_effect + total_income - total_expenses
            if end < current_date:
                current_balance = closing
            elif start > current_date:
                current_balance = opening
            else:
                current_transaction_net = sum((
                    money(row.amount) if row.type == "income" else -money(row.amount)
                    for row in transaction_rows
                    if start <= row.date <= current_date
                ), Decimal("0.00"))
                current_balance_effect = sum((
                    amount for effect_date, amount in balance_effects.items() if effect_date <= current_date
                ), Decimal("0.00"))
                current_balance = opening + current_transaction_net + current_balance_effect
            difference_pct = ((closing - opening) / abs(opening) * Decimal("100")) if opening else Decimal("0.00")
            prior_planned, in_month_planned = _card_planned_amounts(receivable_remainings, row_year, row_month, current_date)
            summaries.append(MonthCardSummaryOut(
                year=row_year,
                month=row_month,
                label=f"{MONTH_NAMES[row_month]} de {row_year}",
                opening_balance=opening,
                current_balance=current_balance,
                total_expenses=total_expenses,
                total_income=total_income,
                closing_balance=closing,
                difference_pct=difference_pct,
                transaction_count=totals["count"],
                prior_planned_receivables_total=prior_planned,
                planned_receivables_total=prior_planned + in_month_planned,
            ))
        return _apply_card_closing_projections(db, current_user.id, summaries, current_date)
    if not transaction_rows:
        return []

    balance_rows = sorted(
        {balance.id: balance for balance, _ in ledger_rows if balance}.values(),
        key=lambda balance: (balance.year, balance.month),
    )

    month_totals: dict[tuple[int, int], dict[str, Decimal | int]] = {}
    for row in transaction_rows:
        period = (row.date.year, row.date.month)
        totals = month_totals.setdefault(
            period,
            {"income": Decimal("0.00"), "expenses": Decimal("0.00"), "realized_net": Decimal("0.00"), "count": 0},
        )
        totals["count"] += 1
        if row.type == "income":
            totals["income"] += row.amount
            if row.date <= current_date:
                totals["realized_net"] += row.amount
        elif row.type == "expense":
            totals["expenses"] += row.amount
            if row.date <= current_date:
                totals["realized_net"] -= row.amount

    periods = sorted(month_totals)
    cumulative_net = [Decimal("0.00")]
    for period in periods:
        totals = month_totals[period]
        cumulative_net.append(cumulative_net[-1] + totals["income"] - totals["expenses"])

    def net_before(period: tuple[int, int]) -> Decimal:
        return cumulative_net[bisect_left(periods, period)]

    configured_balances = {
        (int(row.year), int(row.month)): _to_decimal(row.opening_balance)
        for row in balance_rows
    }
    balance_periods = sorted(configured_balances)

    summaries: list[MonthCardSummaryOut] = []
    for row_year, row_month in reversed(periods):
        period = (row_year, row_month)
        totals = month_totals[period]
        if period in configured_balances:
            opening = configured_balances[period]
        else:
            anchor_index = bisect_left(balance_periods, period) - 1
            if anchor_index >= 0:
                anchor_period = balance_periods[anchor_index]
                opening = configured_balances[anchor_period] + net_before(period) - net_before(anchor_period)
            else:
                opening = net_before(period)

        closing = opening + totals["income"] - totals["expenses"]
        if period < current_period:
            current_balance = closing
        elif period > current_period:
            current_balance = opening
        else:
            current_balance = opening + totals["realized_net"]
        difference_pct = Decimal("0.00")
        if opening:
            difference_pct = ((closing - opening) / abs(opening)) * Decimal("100")
        prior_planned, in_month_planned = _card_planned_amounts(receivable_remainings, row_year, row_month, current_date)

        summaries.append(
            MonthCardSummaryOut(
                year=row_year,
                month=row_month,
                label=f"{MONTH_NAMES[row_month]} de {row_year}",
                opening_balance=opening,
                current_balance=current_balance,
                total_expenses=totals["expenses"],
                total_income=totals["income"],
                closing_balance=closing,
                difference_pct=difference_pct,
                transaction_count=totals["count"],
                prior_planned_receivables_total=prior_planned,
                planned_receivables_total=prior_planned + in_month_planned,
            )
        )

    return _apply_card_closing_projections(db, current_user.id, summaries, current_date)


@router.put("/{year}/{month}/opening-balance", response_model=OpeningBalancePayload)
def set_opening_balance(
    year: int,
    month: int,
    payload: OpeningBalancePayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _month_bounds(year, month)
    row = (
        db.query(MonthlyBalance)
        .filter(
            MonthlyBalance.user_id == current_user.id,
            MonthlyBalance.year == year,
            MonthlyBalance.month == month,
        )
        .first()
    )
    if not row:
        row = MonthlyBalance(user_id=current_user.id, year=year, month=month)
        db.add(row)
    row.opening_balance = payload.opening_balance
    db.commit()
    return {"opening_balance": row.opening_balance}
