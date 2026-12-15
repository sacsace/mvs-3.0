module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('partner_gst_numbers', 'address', { type: Sequelize.TEXT, allowNull: true });
  },
  async down(queryInterface) {
    await queryInterface.removeColumn('partner_gst_numbers', 'address');
  },
};
