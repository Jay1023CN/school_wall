'use strict';

const CONTRIBUTION_TYPES = ['suggest', 'bug'];

function feedbackContribution(feedback) {
  const eligible = Boolean(feedback.user_id && CONTRIBUTION_TYPES.includes(feedback.type));
  return { eligible, onWall: eligible && feedback.status === 'accepted' && Boolean(feedback.contribution_title) };
}

module.exports = { CONTRIBUTION_TYPES, feedbackContribution };
