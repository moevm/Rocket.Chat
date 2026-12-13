import { Permissions } from '@rocket.chat/models';
import { Meteor } from 'meteor/meteor';

import { createOrUpdateProtectedRoleAsync } from '../lib/roles/createOrUpdateProtectedRole';

const ROLE_NAME = 'important-message-marker';

Meteor.startup(async () => {
	await createOrUpdateProtectedRoleAsync(ROLE_NAME, {
		name: ROLE_NAME,
		scope: 'Subscriptions',
		description: 'Role to allow marking messages as important in rooms',
	});
	await Permissions.addRole('mark-message-as-important', ROLE_NAME);
});
