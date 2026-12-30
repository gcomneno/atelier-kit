import { getStudioSignalCloudRows } from '../studio-signal-clouds.js';
import { formString } from './local-item-authoring.js';

/** Recover raw editorial controls solely for display after a rejected mutation.
 * Submitted identity controls label preserved values; they never grant mutation
 * authority or replace canonical immutable IDs during a save.
 * @param {FormData} data
 * @param {unknown[]} [original]
 * @returns {ReturnType<typeof getStudioSignalCloudRows>}
 */
export function submittedSignalCloudRows(data, original = []) {
  const fallback = getStudioSignalCloudRows(original);
  const indexes = [...new Set([...data.keys()].flatMap((key) => {
    const match = /^cloud_(\d+)_/.exec(key);
    return match ? [Number(match[1])] : [];
  }))].sort((a, b) => a - b);
  return indexes.map((index) => {
    const cloud = fallback[index];
    const prefix = `cloud_${index}`;
    const options = [...new Set([...data.keys()].flatMap((key) => {
      const match = new RegExp(`^${prefix}_option_(\\d+)_`).exec(key);
      return match ? [Number(match[1])] : [];
    }))].sort((a, b) => a - b);
    return {
      id: formString(data, `${prefix}_id`, cloud?.id),
      enabled: ['on', 'true', '1'].includes(formString(data, `${prefix}_enabled`)),
      question: formString(data, `${prefix}_question`, cloud?.question),
      hint: formString(data, `${prefix}_hint`, cloud?.hint),
      faq: {
        visible: ['on', 'true', '1'].includes(formString(data, `${prefix}_faq_visible`)),
        answer: formString(data, `${prefix}_faq_answer`, cloud?.faq.answer),
        group: formString(data, `${prefix}_faq_group`, cloud?.faq.group),
        order: formString(data, `${prefix}_faq_order`, cloud?.faq.order)
      },
      options: options.map((optionIndex) => ({
        id: formString(data, `${prefix}_option_${optionIndex}_id`, cloud?.options[optionIndex]?.id),
        label: formString(data, `${prefix}_option_${optionIndex}_label`, cloud?.options[optionIndex]?.label)
      }))
    };
  });
}
