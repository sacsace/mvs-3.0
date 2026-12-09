'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.addColumn('petty_cash_expenses', 'request_key', { type: Sequelize.UUID }, { transaction });
      await queryInterface.addColumn('petty_cash_expenses', 'funding_voucher_id', { type: Sequelize.INTEGER }, { transaction });
      await queryInterface.addIndex('petty_cash_expenses',
        ['tenant_id', 'company_id', 'custodian_id', 'request_key'],
        { name: 'petty_cash_expense_request_key', unique: true, transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.removeIndex('petty_cash_expenses', 'petty_cash_expense_request_key', { transaction });
      await queryInterface.removeColumn('petty_cash_expenses', 'funding_voucher_id', { transaction });
      await queryInterface.removeColumn('petty_cash_expenses', 'request_key', { transaction });
    });
  },
};
