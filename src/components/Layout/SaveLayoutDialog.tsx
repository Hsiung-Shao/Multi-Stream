import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '../../components/ui/dialog';
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from '../../components/ui/app-dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { useStreamStore } from '../../store/useStreamStore';

interface SaveLayoutDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export const SaveLayoutDialog: React.FC<SaveLayoutDialogProps> = ({ open, onOpenChange }) => {
    const { t } = useTranslation('common');
    const [name, setName] = useState('');
    const saveCustomLayout = useStreamStore(state => state.saveCustomLayout);

    const handleSave = async () => {
        if (!name.trim()) return;
        await saveCustomLayout(name.trim());
        setName('');
        onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <AppDialogContent>
                <AppDialogHeader title={t('common.save_layout')} description={t('layout.save_dialog_desc')} />
                <AppDialogBody>
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="name" className="text-[13px]">{t('layout.save_dialog_name')}</Label>
                        <Input
                            id="name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="border-border bg-background"
                            placeholder={t('layout.save_dialog_placeholder')}
                            autoFocus
                        />
                    </div>
                </AppDialogBody>
                <AppDialogFooter>
                    <Button size="sm" variant="outline" className="text-[13px]" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
                    <Button size="sm" className="text-[13px]" onClick={handleSave} disabled={!name.trim()}>{t('common.save')}</Button>
                </AppDialogFooter>
            </AppDialogContent>
        </Dialog>
    );
};
