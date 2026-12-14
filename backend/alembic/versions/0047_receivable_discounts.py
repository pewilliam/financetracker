"""Record discounts applied when settling receivables."""
from alembic import op
import sqlalchemy as sa

revision = "0047_receivable_discounts"
down_revision = "0046_invoice_cycle_due_date"
branch_labels = None
depends_on = None


def upgrade():
    for table in ("receivables", "receivable_payments"):
        op.add_column(table, sa.Column("discount_amount", sa.Numeric(10, 2), nullable=False, server_default="0"))


def downgrade():
    for table in ("receivable_payments", "receivables"):
        op.drop_column(table, "discount_amount")
