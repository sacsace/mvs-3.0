'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.addColumn('petty_cash_expenses', 'kind', {
        type: Sequelize.STRING(10), allowNull: false, defaultValue: 'expense',
      }, { transaction });
      await queryInterface.sequelize.query(`
        ALTER TABLE petty_cash_expenses ADD CONSTRAINT petty_cash_entry_kind_check
        CHECK (kind IN ('expense', 'return'))
      `, { transaction });
    });
  },
};
