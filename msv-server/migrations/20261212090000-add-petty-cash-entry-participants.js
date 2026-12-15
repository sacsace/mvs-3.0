'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.addColumn('petty_cash_expenses', 'approver_id', {
        type: Sequelize.INTEGER, allowNull: true,
      }, { transaction });
      await queryInterface.addColumn('petty_cash_expenses', 'cc_user_ids', {
        type: Sequelize.ARRAY(Sequelize.INTEGER), allowNull: false, defaultValue: [],
      }, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.removeColumn('petty_cash_expenses', 'cc_user_ids', { transaction });
      await queryInterface.removeColumn('petty_cash_expenses', 'approver_id', { transaction });
    });
  },
};
