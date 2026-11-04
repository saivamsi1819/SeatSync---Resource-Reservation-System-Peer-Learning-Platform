const service = require('./admin.service');
const { AppError } = require('../../lib/errors');

function toId(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new AppError(400, 'INVALID_ID', 'A valid numeric ID is required.');
  return n;
}

exports.overview = async (req, res) => {
  res.json({ success: true, data: await service.getOverview() });
};

exports.users = async (req, res) => {
  res.json({ success: true, data: await service.listUsers() });
};

exports.toggleUser = async (req, res) => {
  res.json({
    success: true,
    data: await service.toggleUserStatus(req.user.user_id, toId(req.params.userId), req.body),
  });
};

exports.equipment = async (req, res) => {
  res.json({ success: true, data: await service.listAdminEquipment() });
};

exports.createEquipment = async (req, res) => {
  const id = await service.createEquipment(req.user.user_id, req.body);
  res.status(201).json({ success: true, data: { equipmentId: id } });
};

exports.updateEquipment = async (req, res) => {
  res.json({
    success: true,
    data: await service.updateEquipment(req.user.user_id, toId(req.params.equipmentId), req.body),
  });
};

exports.deleteEquipment = async (req, res) => {
  const result = await service.deleteEquipment(req.user.user_id, toId(req.params.equipmentId));
  res.json({ success: true, message: 'Equipment item removed.', data: result });
};

exports.loans = async (req, res) => {
  res.json({ success: true, data: await service.listAllLoans() });
};

exports.deleteMaintenance = async (req, res) => {
  await service.cancelMaintenance(req.user.user_id, toId(req.params.maintenanceId));
  res.json({ success: true, message: 'Maintenance window removed.' });
};

// DBMS Lab Diagnostics
exports.labTables = async (req, res) => {
  res.json({ success: true, data: await service.getLabTables() });
};

exports.labIndexes = async (req, res) => {
  res.json({ success: true, data: await service.getLabIndexes() });
};

exports.labConstraints = async (req, res) => {
  res.json({ success: true, data: await service.getLabConstraints() });
};

exports.labAudit = async (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const entityType = req.query.entityType || null;
  res.json({ success: true, data: await service.getLabAuditLogs(limit, offset, entityType) });
};

exports.labExplain = async (req, res) => {
  res.json({ success: true, data: await service.explainQuery(req.body.query) });
};

exports.labConcurrency = async (req, res) => {
  res.json({ success: true, data: await service.getConcurrencyStatus() });
};

