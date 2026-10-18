from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, Numeric, UniqueConstraint, event, func
from sqlalchemy.orm import relationship
from app.database import Base


class Invoice(Base):
    __tablename__ = "invoices"
    __table_args__ = (
        UniqueConstraint("credit_card_id", "cycle_due_date", name="uq_invoices_card_cycle_due"),
    )

    id = Column(Integer, primary_key=True)
    credit_card_id = Column(Integer, ForeignKey("credit_cards.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    due_date = Column(Date, nullable=False, index=True)
    cycle_due_date = Column(Date, nullable=False, index=True)
    planned_payment_date = Column(Date, nullable=True)
    total_amount = Column(Numeric(10, 2), nullable=False, default=0)
    paid = Column(Boolean, nullable=False, default=False)
    linked_transaction_id = Column(Integer, ForeignKey("transactions.id"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    user = relationship("User", back_populates="invoices")
    card = relationship("CreditCard", back_populates="invoices")
    items = relationship("InvoiceItem", back_populates="invoice", cascade="all, delete-orphan")
    installment_items = relationship("InstallmentItem", back_populates="invoice", passive_deletes=True)
    transactions = relationship(
        "Transaction",
        foreign_keys="Transaction.invoice_id",
        back_populates="invoice",
    )
    linked_transaction = relationship(
        "Transaction",
        foreign_keys=[linked_transaction_id],
        uselist=False,
        post_update=True,
    )

    @property
    def payment_date(self):
        if self.planned_payment_date:
            return self.planned_payment_date
        from app.services.invoices import card_payment_date
        return card_payment_date(self.cycle_due_date or self.due_date, self.card)

    @property
    def name(self) -> str:
        return self.card.name if self.card else ""

    @property
    def color(self) -> str:
        return self.card.color if self.card else "#3B82F6"


@event.listens_for(Invoice, "before_insert")
def _default_invoice_cycle_due_date(_mapper, _connection, invoice: Invoice) -> None:
    """Keep direct/legacy invoice creation compatible while storing a stable cycle key."""
    if invoice.cycle_due_date is None:
        invoice.cycle_due_date = invoice.due_date
