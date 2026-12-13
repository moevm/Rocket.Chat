import {
	Button,
	Field,
	FieldError,
	FieldGroup,
	FieldLabel,
	FieldRow,
	Modal,
	ModalClose,
	ModalContent,
	ModalFooter,
	ModalFooterControllers,
	ModalHeader,
	ModalTitle,
	TextInput,
} from '@rocket.chat/fuselage';
import { useToastMessageDispatch, useTranslation } from '@rocket.chat/ui-contexts';
import { useId, useState } from 'react';

import { isReservedSidebarGroupName } from '../../../lib/sidebarBuiltinGroups';
import { useUserRoomCategories } from '../../hooks/useUserRoomCategories';

type RenameUserRoomCategoryModalProps = {
	oldName: string;
	onClose: () => void;
};

const RenameUserRoomCategoryModal = ({ oldName, onClose }: RenameUserRoomCategoryModalProps) => {
	const t = useTranslation();
	const dispatchToastMessage = useToastMessageDispatch();
	const { renameCategory } = useUserRoomCategories();
	const titleId = useId();
	const nameFieldId = useId();
	const [name, setName] = useState(oldName);
	const [error, setError] = useState<string | undefined>();
	const [submitting, setSubmitting] = useState(false);

	const handleSubmit = async () => {
		const trimmed = name.trim();
		if (!trimmed || trimmed === oldName) {
			onClose();
			return;
		}
		if (isReservedSidebarGroupName(trimmed)) {
			setError(t('error-user-room-category-name-reserved'));
			return;
		}
		setError(undefined);
		setSubmitting(true);
		try {
			await renameCategory(oldName, trimmed);
			dispatchToastMessage({ type: 'success', message: t('User_room_category_rename_success') });
			onClose();
		} catch (submitError) {
			dispatchToastMessage({ type: 'error', message: submitError ?? t('Something_went_wrong') });
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<Modal aria-labelledby={titleId} onSubmit={() => void handleSubmit()}>
			<ModalHeader>
				<ModalTitle id={titleId}>{t('User_room_category_rename_title')}</ModalTitle>
				<ModalClose tabIndex={-1} onClick={onClose} />
			</ModalHeader>
			<ModalContent mbe={2}>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor={nameFieldId}>{t('User_room_category_name')}</FieldLabel>
						<FieldRow>
							<TextInput
								id={nameFieldId}
								value={name}
								onChange={(e) => setName(e.currentTarget.value)}
								aria-invalid={Boolean(error)}
								aria-describedby={error ? `${nameFieldId}-error` : undefined}
							/>
						</FieldRow>
						{error && (
							<FieldError id={`${nameFieldId}-error`} mbs={4}>
								{error}
							</FieldError>
						)}
					</Field>
				</FieldGroup>
			</ModalContent>
			<ModalFooter>
				<ModalFooterControllers>
					<Button variant='secondary' onClick={onClose}>
						{t('Cancel')}
					</Button>
					<Button variant='primary' loading={submitting} type='submit'>
						{t('Save')}
					</Button>
				</ModalFooterControllers>
			</ModalFooter>
		</Modal>
	);
};

export default RenameUserRoomCategoryModal;
