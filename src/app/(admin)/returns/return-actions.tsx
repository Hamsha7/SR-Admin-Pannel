'use client';
import { ActionButton, ConfirmAction } from '@/components/client';
import { decideReturnAction } from '../ops-actions';

export function ReturnActions({ id, status }: { id: string; status: string }) {
  return (
    <div className="flex gap-1">
      {status === 'requested' && <ActionButton variant="primary" action={() => decideReturnAction(id, 'approved')}>Approve</ActionButton>}
      {status === 'requested' && <ConfirmAction label="Reject" confirmText="Reject this return request?" action={() => decideReturnAction(id, 'rejected')} />}
      {status === 'approved' && <ActionButton action={() => decideReturnAction(id, 'completed')}>Mark completed</ActionButton>}
    </div>
  );
}
