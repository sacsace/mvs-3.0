import { Request, Response } from 'express';
import { QueryTypes } from 'sequelize';
import sequelize from '../config/database';

export const searchHsnSac = async (req: Request, res: Response) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (query.length < 2 || query.length > 100) {
    return res.status(400).json({ success: false, message: 'Enter 2 to 100 characters.' });
  }

  try {
    const data = await sequelize.query(
      `SELECT code, description, kind
       FROM gst_hsn_sac_codes
       WHERE strpos(code, :query) = 1 OR strpos(lower(description), lower(:query)) > 0
       ORDER BY CASE WHEN code = :query THEN 0 WHEN strpos(code, :query) = 1 THEN 1 ELSE 2 END,
         length(code), code
       LIMIT 30`,
      { replacements: { query }, type: QueryTypes.SELECT }
    );
    return res.json({ success: true, data });
  } catch (error) {
    console.error('HSN/SAC lookup failed:', error);
    return res.status(500).json({ success: false, message: 'The HSN/SAC catalog is unavailable.' });
  }
};
