import { useEndpoint, useToastMessageDispatch } from '@rocket.chat/ui-contexts';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useSetCategory } from './useSetCategory';
import type { MovableRoom } from './useUserSidebarCategories';
import { FAVORITES_TARGET, useUserSidebarCategories } from './useUserSidebarCategories';
import { useUserRoomCategories } from '../../../hooks/useUserRoomCategories';

type MoveRoomInput = {
	room: MovableRoom;
	target?: string;
	silent?: boolean;
	sourceUserCategoryName?: string;
	targetUserCategoryName?: string;
	removeUserCategoryName?: string;
	preserveTargetAssignment?: boolean;
};

export const useMoveRoomCategory = () => {
	const { t } = useTranslation();
	const toggleFavoriteEndpoint = useEndpoint('POST', '/v1/rooms.favorite');
	const dispatchToastMessage = useToastMessageDispatch();
	const setCategory = useSetCategory();
	const { customCategories } = useUserSidebarCategories();
	const { addRoomToCategory, removeRoomFromCategory } = useUserRoomCategories();

	return useMutation({
		mutationFn: async ({
			room,
			target,
			silent = false,
			targetUserCategoryName,
			removeUserCategoryName,
			preserveTargetAssignment = false,
		}: MoveRoomInput) => {
			const isInTarget = target === FAVORITES_TARGET ? room.isFavorite : room.categoryId === target;
			const ignoreToast = silent || !room.name;
			let result: { message: string | null } | null;

			if (removeUserCategoryName) {
				await removeRoomFromCategory(removeUserCategoryName, room.rid);
				result = { message: ignoreToast ? null : t('User_room_category_remove_success') };
			} else if (targetUserCategoryName) {
				await addRoomToCategory(targetUserCategoryName, room.rid);
				result = {
					message: ignoreToast
						? null
						: t('__roomName__moved_to__categoryName__', { roomName: room.name, categoryName: targetUserCategoryName }),
				};
			} else if (preserveTargetAssignment) {
				const categoryName = target === FAVORITES_TARGET ? t('Favorites') : customCategories.find((category) => category._id === target)?.name;
				result = {
					message: ignoreToast || !categoryName ? null : t('__roomName__moved_to__categoryName__', { roomName: room.name, categoryName }),
				};
			} else if (target && isInTarget) {
				result = { message: null };
			} else if (!target) {
				if (room.isFavorite) {
					await toggleFavoriteEndpoint({ roomId: room.rid, favorite: false });
				} else {
					await setCategory([room.rid], null);
				}
				result = { message: ignoreToast ? null : t('__roomName__removed_from_category', { roomName: room.name }) };
			} else if (target === FAVORITES_TARGET) {
				await toggleFavoriteEndpoint({ roomId: room.rid, favorite: true });
				result = {
					message: ignoreToast ? null : t('__roomName__moved_to__categoryName__', { roomName: room.name, categoryName: t('Favorites') }),
				};
			} else {
				const category = customCategories.find((category) => category._id === target);
				if (!category) {
					return null;
				}

				await setCategory([room.rid], target);
				result = {
					message: ignoreToast ? null : t('__roomName__moved_to__categoryName__', { roomName: room.name, categoryName: category.name }),
				};
			}

			return result;
		},
		onSuccess: async (result, { room, sourceUserCategoryName, targetUserCategoryName, removeUserCategoryName }) => {
			if (!result) {
				return;
			}

			if (sourceUserCategoryName && !targetUserCategoryName && !removeUserCategoryName) {
				await removeRoomFromCategory(sourceUserCategoryName, room.rid);
			}

			if (result?.message) {
				dispatchToastMessage({ type: 'success', message: result.message });
			}
		},
		onError: (error) => {
			dispatchToastMessage({ type: 'error', message: error });
		},
	});
};
