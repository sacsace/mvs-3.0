'use strict';

const { entries } = require('../data/hsn-sac-codes.json');

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable('gst_hsn_sac_codes', {
        code: { type: Sequelize.STRING(8), allowNull: false, primaryKey: true },
        kind: { type: Sequelize.STRING(3), allowNull: false, primaryKey: true },
        description: { type: Sequelize.TEXT, allowNull: false }
      }, { transaction });

      for (let start = 0; start < entries.length; start += 1000) {
        const rows = entries.slice(start, start + 1000).map(([code, description, kind]) => ({
          code, description, kind
        }));
        await queryInterface.bulkInsert('gst_hsn_sac_codes', rows, { transaction });
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('gst_hsn_sac_codes');
  }
};
