module.exports = context => {
  require('../../third-party-licenses/scripts/third-party-notices.cjs')(context);
  require('./verify.cjs')();
};
