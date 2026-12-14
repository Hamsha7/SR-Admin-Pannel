'use client';
import { ActionButton, ConfirmAction } from '@/components/client';
import { EntityFormButton, type FieldDef } from '@/components/entity-form';
import { deleteReviewAction, moderateReviewAction, saveReviewAction } from '../ops-actions';

export type ProductOption = { value: string; label: string };

export const reviewFields = (products: ProductOption[]): FieldDef[] => [
  { name: 'productId', label: 'Product', type: 'select', options: [{ value: '', label: 'Choose…' }, ...products], required: true },
  { name: 'rating', label: 'Rating', type: 'select', options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${'★'.repeat(n)} (${n})` })), required: true },
  { name: 'authorName', label: 'Customer name', type: 'text', required: true },
  { name: 'city', label: 'City', type: 'text' },
  { name: 'size', label: 'Size bought', type: 'text', hint: 'e.g. 34B' },
  { name: 'shade', label: 'Colour bought', type: 'text', hint: 'e.g. Champagne Nude' },
  { name: 'headline', label: 'Headline', type: 'text' },
  { name: 'text', label: 'Review', type: 'textarea', required: true },
  { name: 'verified', label: 'Verified purchase', type: 'checkbox' },
  { name: 'status', label: 'Status', type: 'select', options: [{ value: 'approved', label: 'Approved (shows in the app)' }, { value: 'pending', label: 'Pending' }, { value: 'rejected', label: 'Rejected' }] },
  { name: 'adminReply', label: 'Atelier reply (public)', type: 'textarea' },
];

export function AddReviewButton({ products }: { products: ProductOption[] }) {
  return (
    <EntityFormButton
      label="Add review"
      variant="primary"
      title="Add review"
      fields={reviewFields(products)}
      initial={{ rating: '5', status: 'approved', verified: true }}
      onSave={(v) => saveReviewAction(null, v)}
    />
  );
}

export function ReviewActions({ review, products }: { review: any; products: ProductOption[] }) {
  const { id, status } = review;
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {status !== 'approved' && <ActionButton variant="primary" action={() => moderateReviewAction(id, 'approved')}>Approve</ActionButton>}
      {status !== 'rejected' && <ActionButton variant="secondary" action={() => moderateReviewAction(id, 'rejected')}>Reject</ActionButton>}
      <EntityFormButton
        label="Edit"
        title="Edit review"
        fields={reviewFields(products)}
        initial={{ ...review, rating: String(review.rating), city: review.city ?? '', size: review.size ?? '', shade: review.shade ?? '', headline: review.headline ?? '', adminReply: review.adminReply ?? '' }}
        onSave={(v) => saveReviewAction(id, v)}
      />
      <ConfirmAction label="Delete" confirmText="Delete this review? The product’s rating and review count update straight away." action={() => deleteReviewAction(id)} />
    </div>
  );
}
