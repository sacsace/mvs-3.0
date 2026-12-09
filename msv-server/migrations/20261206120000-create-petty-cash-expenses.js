'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.createTable('petty_cash_expenses', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
        tenant_id: { type: Sequelize.INTEGER, allowNull: false },
        company_id: { type: Sequelize.INTEGER, allowNull: false },
        custodian_id: { type: Sequelize.INTEGER, allowNull: false },
        amount: { type: Sequelize.DECIMAL(15, 2), allowNull: false },
        description: { type: Sequelize.STRING(500), allowNull: false },
        spent_on: { type: Sequelize.DATEONLY, allowNull: false },
        created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
      }, { transaction });
      await queryInterface.addIndex('petty_cash_expenses',
        ['tenant_id', 'company_id', 'custodian_id', 'spent_on'], { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('petty_cash_expenses');
  },
};
