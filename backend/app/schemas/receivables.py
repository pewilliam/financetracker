from datetime import date, datetime
from decimal import Decimal
from typing import List, Literal, Optional
from pydantic import Field, model_validator
from app.schemas.base import APIModel, PositiveMoney
from app.schemas.categories import CategoryOut


class ReceivablePersonCreate(APIModel):
    name: str = Field(min_length=1, max_length=255)


class ReceivablePersonUpdate(APIModel):
    name: str = Field(min_length=1, max_length=255)


class ReceivablePersonOut(APIModel):
    id: int
    name: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ReceivablePaymentCreate(APIModel):
    amount: PositiveMoney
    settle_with_discount: bool = False
    paid_at: date
    category_id: Optional[int] = None
    category_ids: Optional[List[int]] = None


class ReceivablePaidPayload(APIModel):
    paid_at: date
    category_id: Optional[int] = None
    category_ids: Optional[List[int]] = None


class ReceivablePaymentOut(APIModel):
    id: int
    receivable_id: int
    transaction_id: Optional[int] = None
    amount: Decimal
    discount_amount: Decimal = Decimal("0.00")
    paid_at: date
    created_at: Optional[datetime] = None


class ReceivableExpenseLinkIn(APIModel):
    source_type: Literal["transaction", "invoice_item", "installment_item", "installment_purchase"]
    source_id: int
    installment_scope: Literal["single", "remaining", "all"] = "single"
    allocation_mode: Literal["total", "per_installment"] = "total"


class LinkedExpenseOut(APIModel):
    source_type: str
    source_id: int
    description: str
    amount: Decimal
    date: date
    created_at: Optional[datetime] = None
    origin: str
    invoice_name: Optional[str] = None
    purchase_id: Optional[int] = None
    installment_number: Optional[int] = None
    installment_count: Optional[int] = None
    category_id: Optional[int] = None
    category_ids: List[int] = []
    categories: List[CategoryOut] = []


class ExpenseOptionOut(LinkedExpenseOut):
    available_amount: Decimal
    linked_amount: Decimal = Decimal("0.00")
    receivable_ids: List[int] = []
    transaction_ids: List[int] = []


class ReceivableCreate(APIModel):
    person_id: Optional[int] = None
    person_name: Optional[str] = None
    description: str
    total_amount: PositiveMoney
    due_date: date
    notes: Optional[str] = None
    category_id: Optional[int] = None
    category_ids: Optional[List[int]] = None
    series_count: Optional[int] = None
    allocation_mode: Literal["total", "per_installment"] = "total"
    installment_amounts: Optional[List[PositiveMoney]] = Field(default=None, min_length=1, max_length=60)
    expense_link: Optional[ReceivableExpenseLinkIn] = None

    @model_validator(mode="after")
    def validate_installment_amounts(self):
        if self.installment_amounts is None or self.series_count is None:
            return self
        if len(self.installment_amounts) != self.series_count:
            raise ValueError("Installment amounts must match series count")
        return self


class ReceivableUpdate(APIModel):
    person_id: Optional[int] = None
    person_name: Optional[str] = None
    description: Optional[str] = None
    total_amount: Optional[PositiveMoney] = None
    due_date: Optional[date] = None
    notes: Optional[str] = None
    category_id: Optional[int] = None
    category_ids: Optional[List[int]] = None
    series_count: Optional[int] = None
    allocation_mode: Optional[Literal["total", "per_installment"]] = None
    installment_amounts: Optional[List[PositiveMoney]] = Field(default=None, min_length=1, max_length=60)
    expense_link: Optional[ReceivableExpenseLinkIn] = None

    @model_validator(mode="after")
    def validate_installment_amounts(self):
        if self.installment_amounts is None or self.series_count is None:
            return self
        if len(self.installment_amounts) != self.series_count:
            raise ValueError("Installment amounts must match series count")
        return self


class ReceivableOut(APIModel):
    id: int
    person_id: int
    person_name: str
    person: Optional[ReceivablePersonOut] = None
    description: str
    total_amount: Decimal
    received_amount: Decimal
    discount_amount: Decimal = Decimal("0.00")
    remaining_amount: Decimal
    due_date: date
    status: str
    paid_at: Optional[date] = None
    notes: Optional[str] = None
    category_id: Optional[int] = None
    category_ids: List[int] = []
    category: Optional[CategoryOut] = None
    categories: List[CategoryOut] = []
    series_id: Optional[str] = None
    series_installment_number: Optional[int] = None
    series_installment_count: Optional[int] = None
    linked_expense_amount: Optional[Decimal] = None
    linked_expense_excess_amount: Decimal = Decimal("0.00")
    linked_expense: Optional[LinkedExpenseOut] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    payments: List[ReceivablePaymentOut] = []


class ReceivableGroupCounts(APIModel):
    overdue: int = 0
    pending: int = 0
    partial: int = 0
    paid: int = 0


class ReceivableBoardSummary(APIModel):
    total_open: Decimal
    open_count: int
    total_overdue: Decimal
    overdue_count: int
    due_this_month: Decimal
    received_this_month: Decimal
    group_counts: ReceivableGroupCounts
