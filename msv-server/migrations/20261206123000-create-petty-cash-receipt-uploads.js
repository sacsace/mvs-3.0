'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.createTable('petty_cash_receipt_uploads', {
        id: { type: Sequelize.UUID, primaryKey: true },
        token_hash: { type: Sequelize.STRING(64), allowNull: false, unique: true },
        tenant_id: { type: Sequelize.INTEGER, allowNull: false },
        company_id: { type: Sequelize.INTEGER, allowNull: false },
        custodian_id: { type: Sequelize.INTEGER, allowNull: false },
        expires_at: { type: Sequelize.DATE, allowNull: false },
        receipt_data: { type: Sequelize.BLOB },
        receipt_type: { type: Sequelize.STRING(32) },
      }, { transaction });
      await queryInterface.addIndex('petty_cash_receipt_uploads', ['expires_at'], { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('petty_cash_receipt_uploads');
  },
};
