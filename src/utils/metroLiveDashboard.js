const trustedWeatherSources = new Set(['live', 'cache', 'direct-client']);
const weatherWarningPattern = /rain|drizzle|thunder|storm|fog|mist|snow/i;

export function filterMetroLiveRecords({
  announcements = [],
  reports = [],
  station = '',
  announcementCategory = '',
  reportCategory = '',
  activeTab = 'official'
}) {
  const filteredAnnouncements = announcements.filter(announcement => {
    if (activeTab === 'community') return false;
    if (announcement.source !== activeTab) return false;
    if (announcementCategory && announcement.category !== announcementCategory) return false;
    const affectedStations = announcement.affectedStations || [];
    return !station || affectedStations.length === 0 || affectedStations.includes(station);
  });

  const filteredReports = activeTab !== 'community' ? [] : reports.filter(report => (
    report.status === 'approved'
    && report.resolutionStatus !== 'resolved'
    && !report.resolvedAt
    && (!station || report.station === station)
    && (!reportCategory || report.category === reportCategory)
  ));

  return { announcements: filteredAnnouncements, reports: filteredReports };
}

export function getStationAlertSummary(stations = [], announcements = [], reports = []) {
  const byStation = new Map(stations.map(name => [name, {
    name,
    official: 0,
    administrator: 0,
    community: 0
  }]));
  const affectedStations = { official: new Set(), administrator: new Set(), community: new Set() };

  announcements.forEach(announcement => {
    if (!['official', 'administrator'].includes(announcement.source)) return;
    (announcement.affectedStations || []).forEach(name => {
      const station = byStation.get(name);
      if (!station) return;
      station[announcement.source] += 1;
      affectedStations[announcement.source].add(name);
    });
  });

  reports.forEach(report => {
    if (
      report.status !== 'approved'
      || report.resolutionStatus === 'resolved'
      || report.resolvedAt
    ) return;
    const station = byStation.get(report.station);
    if (!station) return;
    station.community += 1;
    affectedStations.community.add(report.station);
  });

  return {
    stations: Array.from(byStation.values()),
    official: affectedStations.official.size,
    administrator: affectedStations.administrator.size,
    community: affectedStations.community.size
  };
}

export function getWeatherCommuterAdvisory(weather) {
  if (!weather || !trustedWeatherSources.has(weather.source)) return null;

  const condition = typeof weather.condition === 'string' ? weather.condition.trim() : '';
  const precipitation = Number(weather.precipitation);
  const hasPrecipitation = Number.isFinite(precipitation) && precipitation > 0;
  const warning = weatherWarningPattern.test(condition) || hasPrecipitation;

  return {
    condition: condition || 'Current conditions',
    warning,
    source: weather.source,
    updatedAt: weather.updatedAt || weather.observedAt || null
  };
}
