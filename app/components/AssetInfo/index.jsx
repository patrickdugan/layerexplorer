/**
 *
 * AssetInfo
 *
 */

import React from 'react';
import PropTypes from 'prop-types';
import { compose } from 'redux';
import { connect } from 'react-redux';
import { routeActions } from 'redux-simple-router';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import moment from 'moment/src/moment';

import SanitizedFormattedNumber from 'components/SanitizedFormattedNumber';
import { FormattedUnixDateTime } from 'components/FormattedDateTime';
import { API_URL_BASE } from 'containers/App/constants';
import { encodePathSegment, sanitizeExternalUrl } from 'utils/security';

function AssetInfo(asset) {
  const rawAssetURL = `${API_URL_BASE}/getproperty/${encodePathSegment(asset.propertyid)}`;

  let tokenName;
  let propertyID;
  if (![4, -22, 25, 26].includes(asset.type_int)) {
    tokenName = (
      <tr>
        <td className="field">Name</td>
        <td>
          <strong>{asset.name || asset.propertyname || asset.type}</strong>
        </td>
      </tr>
    );
    propertyID = (
      <tr>
        <td className="field">PropertyID</td>
        <td>
          <strong>#{asset.propertyid}</strong>
        </td>
      </tr>
    );
  }

  if (asset.type_int === 28) {
    tokenName = (
      <tr>
        <td className="field">Ecosystem</td>
        <td>
          <strong>{asset.ecosystem}</strong>
        </td>
      </tr>
    );
  }

  if(asset.type_int === 65534){
    propertyID= (
      <tr>
        <td className="field">Feature Activation</td>
        <td>
          <strong>#{asset.name}</strong>
        </td>
      </tr>
    );
  }
  let asseturl;
  const Strike = styled.span`
    text-decoration: line-through;
  `;
  const flags = asset.flags || {};
  const safeAssetUrl = sanitizeExternalUrl(asset.url);
  if (flags.duplicate || flags.scam) {
    asseturl = (
      <td>
        <Strike>{asset.url}</Strike> See Warning - Be Careful
      </td>
    );
  } else if (safeAssetUrl) {
    asseturl = (
      <td>
        <a href={safeAssetUrl} target="_blank" rel="noopener noreferrer">
          {asset.url}
        </a>
      </td>
    );
  } else {
    asseturl = <td>{asset.url}</td>;
  }

  let registeredMessage;
  if (flags.registered) {
    registeredMessage = (
      <td>{asset.rdata}</td>
    );
  } else {
    registeredMessage = (
      <td>
        This property is not registered with LayerExplorer.info. Please see{' '}
        <a href="/promote">Promote Your Property</a> for further details.
      </td>
    );
  }

  let assetData;
  if (asset.data) {
    assetData = (
      <tr>
        <td className="field">Data</td>
        <td>
          <span>{asset.data}</span>
        </td>
      </tr>
    );
  }
  const crowdsaleClosed = (asset.deadline * 1000) <= moment.utc().valueOf();
  const closingLabel = crowdsaleClosed ? 'Closed' : 'Closing';
  return (
    <tbody>
      <tr>
        <td className="field">Total</td>
        <td>
          <strong>
            <SanitizedFormattedNumber value={asset.totaltokens} /> Tokens
          </strong>
        </td>
      </tr>
      {tokenName}
      {propertyID}
      <tr>
        <td className="field">Created</td>
        <td>
          <span id="ldatetime">
            <FormattedUnixDateTime datetime={asset.blocktime} useSeconds={false} />
          </span>
        </td>
      </tr>
      {asset.type_int===51 &&
        <tr>
          <td className="field">{closingLabel}</td>
          <td>
            <span id="ldatetime">
              <FormattedUnixDateTime datetime={asset.deadline} useSeconds={false} />
            </span>
          </td>
        </tr>
      }
      {assetData}
      <tr>
        <td className="field">Issuer</td>
        <td>
          <Link
            to={{
              pathname: `/address/${asset.issuer}`,
              state: { state: asset.state },
            }}
          >
            {asset.issuer}
          </Link>
        </td>
      </tr>
      <tr>
        <td className="field">Category</td>
        <td>
          <span id="lblocknum">{asset.category}</span>
        </td>
      </tr>
      <tr>
        <td className="field">Divisible</td>
        <td>
          <span id="lblocknum">{asset.divisible ? 'True' : 'False'}</span>
        </td>
      </tr>
      <tr className="d-none">
        <td className="field">Distribution</td>
        <td>
          <span id="lblocknum">Coming soon...</span>
        </td>
      </tr>
      {asseturl && (
        <tr>
          <td className="field">URL</td>
          {asseturl}
        </tr>
      )}
      <tr className="d-none">
        <td className="field">Price</td>
        <td>
          <span id="lblocknum">Coming soon...</span>
        </td>
      </tr>
      <tr className="d-none">
        <td className="field">Markets</td>
        <td>
          <span id="lblocknum">Coming soon...</span>
        </td>
      </tr>
      <tr>
        <td className="field">Raw Data</td>
        <td>
          <span id="lrawgettx">
            <a href={rawAssetURL}>Click here for raw info</a>
          </span>
        </td>
      </tr>
      <tr>
        <td className="field">Registration</td>
        {registeredMessage}
      </tr>
    </tbody>
  );
}

AssetInfo.propTypes = {};

function mapDispatchToProps(dispatch) {
  return {
    changeRoute: url => dispatch(routeActions.push(url)),
    dispatch,
  };
}

const withConnect = connect(
  null,
  mapDispatchToProps,
);

export default compose(withConnect)(AssetInfo);
