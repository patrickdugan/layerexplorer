/* eslint-disable global-require,camelcase */
import isEmpty from 'lodash/isEmpty';
import { sanitizeNumericId } from 'utils/security';

export default (id, propertyinfo = {}) => {
  let logo;
  const { flags, type_int } = propertyinfo;
  const safeId = sanitizeNumericId(id);

  try {
    if (type_int === 4) {
      logo = require('images/sendall.png');
    } else if (!isEmpty(flags, true)) {
      if (flags.duplicate) {
        logo = require('images/tokenduplicate.png');
      } else if (flags.scam) {
        logo = require('images/tokenscam.png');
      } else if (flags.replaced) {
        logo = require('images/tokenreplaced.png');
      } else if (flags.registered && safeId !== null) {
        logo = require(`images/token${safeId}.png`);
      } else if (flags.invalid && safeId !== null) {
        // logo = require(`images/tokenwarn.png`);
        logo = require(`images/token${safeId}.png`);
      } else {
        logo = require('images/tokendefault.png');
      }
    } else if (safeId !== null) {
      logo = require(`images/token${safeId}.png`);
    } else {
      logo = require('images/tokendefault.png');
    }
  } catch (e) {
    if (id > 2147483650) {
      logo = require('images/test-dev-icon.png');
    } else if (flags && flags.registered) {
      logo = require('images/tokenregistered.png');
    } else {
      logo = require('images/tokendefault.png');
    }
  }
  return logo;
};
