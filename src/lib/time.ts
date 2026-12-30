const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const clock = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' });

export const formatDate = (value: string): string => day.format(new Date(value));
export const formatClock = (value: string | number): string => clock.format(new Date(value));
