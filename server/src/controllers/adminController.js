const adminService = require('../services/adminService');
const schedulerService = require('../services/schedulerService');
const testClock = require('../utils/testClock');
const { sendSuccess } = require('../utils/apiResponse');

async function listCompanies(_req, res, next) {
  try {
    const companies = await adminService.listCompanies();
    return sendSuccess(res, { statusCode: 200, message: 'Companies retrieved', data: { companies } });
  } catch (err) {
    return next(err);
  }
}

async function listUsers(_req, res, next) {
  try {
    const users = await adminService.listUsers();
    return sendSuccess(res, { statusCode: 200, message: 'Users retrieved', data: { users } });
  } catch (err) {
    return next(err);
  }
}

async function createUser(req, res, next) {
  try {
    const user = await adminService.createUser(req.body);
    return sendSuccess(res, { statusCode: 201, message: 'User created', data: { user } });
  } catch (err) {
    return next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const user = await adminService.updateUser(req.params.id, req.body);
    return sendSuccess(res, { statusCode: 200, message: 'User updated', data: { user } });
  } catch (err) {
    return next(err);
  }
}

async function listPackages(_req, res, next) {
  try {
    const packages = await adminService.listPackages();
    return sendSuccess(res, { statusCode: 200, message: 'Packages retrieved', data: { packages } });
  } catch (err) {
    return next(err);
  }
}

async function createPackage(req, res, next) {
  try {
    const pkg = await adminService.createPackage(req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Package created', data: { package: pkg } });
  } catch (err) {
    return next(err);
  }
}

async function updatePackage(req, res, next) {
  try {
    const pkg = await adminService.updatePackage(req.params.id, req.body);
    return sendSuccess(res, { statusCode: 200, message: 'Package updated', data: { package: pkg } });
  } catch (err) {
    return next(err);
  }
}

async function listHolidays(_req, res, next) {
  try {
    const holidays = await adminService.listHolidays();
    return sendSuccess(res, { statusCode: 200, message: 'Holidays retrieved', data: { holidays } });
  } catch (err) {
    return next(err);
  }
}

async function createHoliday(req, res, next) {
  try {
    const holiday = await adminService.createHoliday(req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Holiday created', data: { holiday } });
  } catch (err) {
    return next(err);
  }
}

async function updateHoliday(req, res, next) {
  try {
    const holiday = await adminService.updateHoliday(req.params.id, req.body);
    return sendSuccess(res, { statusCode: 200, message: 'Holiday updated', data: { holiday } });
  } catch (err) {
    return next(err);
  }
}

async function deleteHoliday(req, res, next) {
  try {
    const result = await adminService.deleteHoliday(req.params.id);
    return sendSuccess(res, { statusCode: 200, message: 'Holiday deleted', data: result });
  } catch (err) {
    return next(err);
  }
}

async function listRoutingRules(_req, res, next) {
  try {
    const routingRules = await adminService.listRoutingRules();
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Routing rules retrieved',
      data: { routingRules },
    });
  } catch (err) {
    return next(err);
  }
}

async function createRoutingRule(req, res, next) {
  try {
    const routingRule = await adminService.createRoutingRule(req.body);
    return sendSuccess(res, {
      statusCode: 201,
      message: 'Routing rule created',
      data: { routingRule },
    });
  } catch (err) {
    return next(err);
  }
}

async function updateRoutingRule(req, res, next) {
  try {
    const routingRule = await adminService.updateRoutingRule(req.params.id, req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Routing rule updated',
      data: { routingRule },
    });
  } catch (err) {
    return next(err);
  }
}

async function getSchedulerStatus(_req, res, next) {
  try {
    const jobs = await schedulerService.getSchedulerStatus();
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Scheduler status retrieved',
      data: { jobs },
    });
  } catch (err) {
    return next(err);
  }
}

async function triggerSchedulerRun(req, res, next) {
  try {
    console.info(`[Scheduler][Manual] Triggered by ${req.user?.email || 'unknown'} at ${new Date().toISOString()}`);
    const result = await schedulerService.runSchedulerCycle({ cooldownMs: 0, source: 'manual' });
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Scheduler cycle executed',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getTestClock(_req, res, next) {
  try {
    const clock = await testClock.getTestClockStatus();
    return sendSuccess(res, { statusCode: 200, message: 'Test clock status', data: clock });
  } catch (err) {
    return next(err);
  }
}

async function setTestClock(req, res, next) {
  try {
    const clock = await testClock.setTestClock(req.body.effectiveNow);
    return sendSuccess(res, { statusCode: 200, message: 'Test clock updated', data: clock });
  } catch (err) {
    return next(err);
  }
}

async function resetTestClock(_req, res, next) {
  try {
    const clock = await testClock.resetTestClock();
    return sendSuccess(res, { statusCode: 200, message: 'Test clock reset to real time', data: clock });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listCompanies,
  listUsers,
  createUser,
  updateUser,
  listPackages,
  createPackage,
  updatePackage,
  listHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday,
  listRoutingRules,
  createRoutingRule,
  updateRoutingRule,
  getSchedulerStatus,
  triggerSchedulerRun,
  getTestClock,
  setTestClock,
  resetTestClock,
};
