// On their own, so views that import each other can use them while loading.
export const PLANE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 0 1.6 1.2 1.6 2.8V9l7.4 4.6v2.2l-7.4-2.2v4.2l2.4 1.9v1.7l-4-1.1-4 1.1v-1.7l2.4-1.9v-4.2L3 15.8v-2.2L10.4 9V4.8C10.4 3.2 11 2 12 2z"/></svg>`;
export const TRAIN = `<svg class="train" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM5 11h14M8.5 14h.01M15.5 14h.01M9 17l-2.5 4M15 17l2.5 4"/></svg>`;

/** Marks a flight or train more than one traveler is on. */
export const TOGETHER = `<span class="tog"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 2.8-6.5 6.5-6.5s6.5 2.5 6.5 6.5M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2c2.2.9 3.5 3 3.5 5.8"/></svg>Traveling together</span>`;
