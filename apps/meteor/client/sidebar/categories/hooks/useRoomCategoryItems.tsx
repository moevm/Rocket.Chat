import { Icon } from '@rocket.chat/fuselage';
import { useIsEnterprise } from '@rocket.chat/ui-client';
import { useSetting } from '@rocket.chat/ui-contexts';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useCategoryModals } from './useCategoryModals';
import { useMoveRoomCategory } from './useMoveRoomCategory';
import type { MovableRoom } from './useUserSidebarCategories';
import { FAVORITES_TARGET, useUserSidebarCategories } from './useUserSidebarCategories';
import { useUserRoomCategories } from '../../../hooks/useUserRoomCategories';

export const useRoomCategoryItems = (room: MovableRoom) => {
	const { t } = useTranslation();
	const { customCategories } = useUserSidebarCategories();
	const { data: { isEnterprise = false } = {} } = useIsEnterprise();
	const moveRoomCategory = useMoveRoomCategory();
	const { openCreate } = useCategoryModals();
	const { data: userRoomCategories = [] } = useUserRoomCategories();
	const isFavoritesEnabled = useSetting('Favorite_Rooms', true);

	return useMemo(() => {
		const currentUserRoomCategory = userRoomCategories.find((category) => category.roomIds?.includes(room.rid));
		const current =
			!currentUserRoomCategory && !room.isFavorite && room.categoryId
				? customCategories.find((category) => category._id === room.categoryId)
				: undefined;
		const selected = <Icon name='check' size='x16' />;

		const moveToItems = [
			...(isFavoritesEnabled
				? [
						{
							id: 'favorites',
							icon: 'star' as const,
							content: t('Favorites'),
							onClick: async () =>
								moveRoomCategory.mutateAsync({
									room,
									target: FAVORITES_TARGET,
									sourceUserCategoryName: currentUserRoomCategory?.name,
									preserveTargetAssignment: Boolean(currentUserRoomCategory && room.isFavorite),
								}),
							addon: room.isFavorite && !currentUserRoomCategory ? selected : undefined,
						},
					]
				: []),
			...customCategories.map((category) => ({
				id: category._id,
				icon: 'folder' as const,
				content: category.name,
				onClick: async () =>
					moveRoomCategory.mutateAsync({
						room,
						target: category._id,
						sourceUserCategoryName: currentUserRoomCategory?.name,
						preserveTargetAssignment: Boolean(currentUserRoomCategory && room.categoryId === category._id),
					}),
				addon: current?._id === category._id ? selected : undefined,
			})),
			...userRoomCategories.map((category) => ({
				id: `user-room-category:${category.name}`,
				icon: 'folder' as const,
				content: category.name,
				onClick: async () => moveRoomCategory.mutateAsync({ room, targetUserCategoryName: category.name }),
				addon: currentUserRoomCategory?.name === category.name ? selected : undefined,
			})),
			...(isEnterprise ? [{ id: 'newCategory', icon: 'plus' as const, content: t('New_category'), onClick: () => openCreate(room) }] : []),
		];

		const currentName = currentUserRoomCategory?.name ?? current?.name ?? (room.isFavorite ? t('Favorites') : undefined);
		const removeItem = currentName
			? {
					id: 'removeFromCategory',
					icon: 'cross' as const,
					content: t('Remove_from__categoryName__', { categoryName: currentName }),
					onClick: async () =>
						moveRoomCategory.mutateAsync(
							currentUserRoomCategory ? { room, removeUserCategoryName: currentUserRoomCategory.name } : { room },
						),
				}
			: undefined;

		return { moveToItems, removeItem };
	}, [room, customCategories, userRoomCategories, isFavoritesEnabled, t, isEnterprise, moveRoomCategory, openCreate]);
};
