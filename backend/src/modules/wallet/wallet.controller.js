const walletService = require('./wallet.service');

async function getMe(req, res, next) {
  try {
    const userId = req.user.user_id || req.user.userId;
    const data = await walletService.getWallet(userId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function setPin(req, res, next) {
  try {
    const userId = req.user.user_id || req.user.userId;
    const result = await walletService.setPin(userId, req.body.pin);
    res.json({ success: true, message: result.message });
  } catch (err) {
    next(err);
  }
}

async function topUp(req, res, next) {
  try {
    const userId = req.user.user_id || req.user.userId;
    const data = await walletService.topUpWallet(userId, req.body.amountPaise);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function getTransactions(req, res, next) {
  try {
    const userId = req.user.user_id || req.user.userId;
    const data = await walletService.getTransactions(userId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMe,
  setPin,
  topUp,
  getTransactions,
};
