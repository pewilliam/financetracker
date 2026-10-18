"""Separate an invoice cycle from its one-off due date

Revision ID: 0046_invoice_cycle_due_date
Revises: 0045_receivable_expense_amount
"""
from alembic import op
import sqlalchemy as sa


revision = "0046_invoice_cycle_due_date"
down_revision = "0045_receivable_expense_amount"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("invoices", sa.Column("cycle_due_date", sa.Date(), nullable=True))
    op.execute(sa.text("UPDATE invoices SET cycle_due_date = due_date"))
    op.alter_column("invoices", "cycle_due_date", existing_type=sa.Date(), nullable=False)
    op.create_index("ix_invoices_cycle_due_date", "invoices", ["cycle_due_date"])
    op.drop_constraint("uq_invoices_card_due", "invoices", type_="unique")
    op.create_unique_constraint(
        "uq_invoices_card_cycle_due",
        "invoices",
        ["credit_card_id", "cycle_due_date"],
    )


def downgrade():
    op.drop_constraint("uq_invoices_card_cycle_due", "invoices", type_="unique")
    op.create_unique_constraint("uq_invoices_card_due", "invoices", ["credit_card_id", "due_date"])
    op.drop_index("ix_invoices_cycle_due_date", table_name="invoices")
    op.drop_column("invoices", "cycle_due_date")
