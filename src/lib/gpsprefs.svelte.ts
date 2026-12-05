/** Valg for nedlasting til Strava, delt mellom knappene. */
export const gpsPrefs = $state<{ follow: boolean; cut: boolean; format: 'fit' | 'gpx' }>({ follow: true, cut: true, format: 'fit' });
