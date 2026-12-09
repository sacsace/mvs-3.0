'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable('recurring_task_templates');
    if (columns.annual_due_month) return;
    await queryInterface.addColumn('recurring_task_templates', 'annual_due_month', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('recurring_task_templates', 'annual_due_month');
  },
};
