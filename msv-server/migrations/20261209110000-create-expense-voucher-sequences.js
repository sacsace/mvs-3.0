'use strict';

module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`
        CREATE TABLE expense_voucher_sequences (
          tenant_id INTEGER NOT NULL,
          company_id INTEGER NOT NULL,
          voucher_year INTEGER NOT NULL,
          last_number BIGINT NOT NULL,
          PRIMARY KEY (tenant_id, company_id, voucher_year)
        )
      `, { transaction });

      // Continue existing four-digit sequential numbers. Legacy timestamp numbers stay assigned.
      await sequelize.query(`
        INSERT INTO expense_voucher_sequences (tenant_id, company_id, voucher_year, last_number)
        SELECT expense.tenant_id, expense.company_id,
               COALESCE(
                 SUBSTRING(voucher.number FROM '^PV-([0-9]{4})-[A-Z0-9]{3}-[0-9]{4}$'),
                 SUBSTRING(voucher.number FROM '([0-9]{4})-[0-9]{4}$')
               )::int,
               MAX(RIGHT(voucher.number, 4)::bigint)
        FROM expense_reports AS expense
        CROSS JOIN LATERAL (VALUES
          (UPPER(BTRIM(expense.expense_id))),
          (UPPER(BTRIM(expense.items -> 'meta' ->> 'voucherNo')))
        ) AS voucher(number)
        WHERE expense.tenant_id IS NOT NULL AND expense.company_id IS NOT NULL
          AND voucher.number ~ '^PV-(([A-Z0-9]{1,16}-)?[0-9]{4}|[0-9]{4}-[A-Z0-9]{3})-[0-9]{4}$'
        GROUP BY 1, 2, 3
      `, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('expense_voucher_sequences');
  },
};
