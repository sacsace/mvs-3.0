'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.addColumn('petty_cash_expenses', 'receipt_data', {
        type: Sequelize.BLOB, allowNull: true,
      }, { transaction });
      await queryInterface.addColumn('petty_cash_expenses', 'receipt_type', {
        type: Sequelize.STRING(32), allowNull: true,
      }, { transaction });
      await queryInterface.sequelize.query(
        `ALTER TABLE petty_cash_expenses ADD CONSTRAINT petty_cash_expense_receipt_required
          CHECK (receipt_data IS NOT NULL AND octet_length(receipt_data) BETWEEN 1 AND 5242880
            AND receipt_type IS NOT NULL AND receipt_type IN ('application/pdf', 'image/jpeg', 'image/png'))
          NOT VALID`,
        { transaction }
      );
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.removeConstraint('petty_cash_expenses', 'petty_cash_expense_receipt_required', { transaction });
      await queryInterface.removeColumn('petty_cash_expenses', 'receipt_type', { transaction });
      await queryInterface.removeColumn('petty_cash_expenses', 'receipt_data', { transaction });
    });
  },
};
