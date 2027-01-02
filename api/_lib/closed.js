/**
 * Yopilgan (arxivlangan) loyihaga tegishli emas. Yopilgan loyihaning ochiq vazifa va maqsadlari o'chirilmaydi,
 * faqat kundalik ro'yxat, son va eslatmalarga chiqmaydi; qayta ochilsa, o'z holida qaytadi.
 */
export const notClosed = (ref) => `NOT EXISTS (SELECT 1 FROM lifeos.spaces zs WHERE zs.id = ${ref} AND zs.archived_at IS NOT NULL)`;
