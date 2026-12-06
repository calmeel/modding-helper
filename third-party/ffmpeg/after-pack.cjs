const path = require('node:path');
module.exports = context => {
  require('../../third-party-licenses/scripts/third-party-notices.cjs').checkPackagedNotices(context);
  require('./verify.cjs')(path.join(context.appOutDir, 'resources'));
};
