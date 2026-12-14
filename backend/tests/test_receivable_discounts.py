import unittest
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Receivable, ReceivablePerson, Transaction, User
from app.routers.months import _open_receivable_remainings
from app.routers.receivables import _register_payment, delete_receivable_payment, receivable_board_summary
from app.routers.transactions import update_transaction, delete_transaction
from app.schemas.transactions import TransactionUpdate


class ReceivableDiscountTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        self.user = User(name="Teste", email="discount@example.com", password_hash="hash")
        person = ReceivablePerson(user=self.user, name="Ana")
        self.receivable = Receivable(user=self.user, person=person, description="Conta", total_amount=Decimal("100"), received_amount=Decimal("0"), due_date=date.today())
        self.db.add(self.receivable)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_discount_settles_and_cancellation_restores_balance(self):
        result = _register_payment(self.db, self.user.id, self.receivable, Decimal("99"), date.today(), [], True)
        self.assertEqual(result.received_amount, Decimal("99"))
        self.assertEqual(result.discount_amount, Decimal("1"))
        self.assertEqual(result.remaining_amount, 0)
        self.assertEqual(result.status, "paid")
        payment = result.payments[0]
        self.assertEqual(payment.discount_amount, Decimal("1"))
        self.assertEqual(payment.transaction.amount, Decimal("99"))
        self.assertEqual(_open_receivable_remainings(self.db, self.user.id), [])
        self.assertEqual(receivable_board_summary(db=self.db, current_user=self.user).total_open, 0)
        with self.assertRaises(HTTPException):
            update_transaction(payment.transaction_id, TransactionUpdate(amount=Decimal("98")), self.db, self.user)
        with self.assertRaises(HTTPException):
            delete_transaction(payment.transaction_id, self.db, self.user)
        transaction_id = payment.transaction_id
        result = delete_receivable_payment(result.id, payment.id, self.db, self.user)
        self.assertEqual(result.discount_amount, 0)
        self.assertEqual(result.received_amount, 0)
        self.assertEqual(result.remaining_amount, Decimal("100"))
        self.assertNotEqual(result.status, "paid")
        self.assertIsNone(self.db.get(Transaction, transaction_id))

    def test_partial_payment_keeps_balance_open(self):
        result = _register_payment(self.db, self.user.id, self.receivable, Decimal("99"), date.today(), [])
        self.assertEqual(result.discount_amount, 0)
        self.assertEqual(result.remaining_amount, Decimal("1"))
        self.assertEqual(result.status, "partial")
