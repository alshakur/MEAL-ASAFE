import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Maximize2, PlusCircle, Trash2, X } from 'lucide-react';
import { OFFICIAL_GEO_COMMUNES, OFFICIAL_GEO_SITES } from '../../data/initialWorkbookData';
import { Activity, GeoCommune, GlobalFilters, MealDataset } from '../../types/meal';
import { formatMoney, getFilteredCommunes } from '../../utils/auditEngine';
import { exportGeoCsv } from '../../utils/exportUtils';
import { ChartCanvas } from '../ChartCanvas';
import { ChartConfiguration } from 'chart.js';

interface Module4GeographyProps {
  dataset: MealDataset;
  activities: Activity[];
  filters: GlobalFilters;
  darkMode: boolean;
  projectName?: string;
  activeYear?: number;
  onSelectCommuneFilter: (region: string, dept: string, commune: string) => void;
  onAssignCommune: (actId: string, commune: string) => void;
  onAddCommune: (commune: GeoCommune) => void;
  onDeleteCommune: (name: string) => void;
  canEdit?: boolean;
  canExport?: boolean;
}

const ZONE_COLORS = [
  { label: 'Teal', value: '#0D9488' },
  { label: 'Marine', value: '#134074' },
  { label: 'Ambre', value: '#D97706' },
  { label: 'Indigo', value: '#312E81' },
  { label: 'Rose', value: '#E11D48' },
];

export const Module4Geography: React.FC<Module4GeographyProps> = ({
  dataset,
  activities,
  filters,
  darkMode,
  projectName = 'Voix EssentiELLES',
  activeYear = 2026,
  onSelectCommuneFilter,
  onAssignCommune,
  onAddCommune,
  onDeleteCommune,
  canEdit = true,
  canExport = true,
}) => {
  const [compareLevel, setCompareLevel] = useState<'commune' | 'dept' | 'region'>('commune');
  const [assignChoices, setAssignChoices] = useState<Record<string, string>>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newDept, setNewDept] = useState('');
  const [newRegion, setNewRegion] = useState('');
  const [newLat, setNewLat] = useState('14.7167');
  const [newLng, setNewLng] = useState('-17.4677');
  const [newSessions, setNewSessions] = useState('0');
  const [newBenefF, setNewBenefF] = useState('');
  const [newBenefH, setNewBenefH] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [newActivitiesText, setNewActivitiesText] = useState(activities[0]?.id || '');
  const [newPartnersText, setNewPartnersText] = useState('');
  const [newColor, setNewColor] = useState('#0D9488');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const isCustomGeo = dataset.customCommunes !== undefined;
  const activeSourceCommunes = isCustomGeo ? dataset.customCommunes || [] : OFFICIAL_GEO_COMMUNES;

  const communes = useMemo(() => getFilteredCommunes(filters, dataset), [filters, dataset]);
  const regionsSet = useMemo(() => new Set(communes.map((c) => c.region)), [communes]);
  const deptsSet = useMemo(() => new Set(communes.map((c) => c.dept)), [communes]);
  const totalSessions = communes.reduce((s, c) => s + (c.sessionsA3 || 0), 0);
  const totalF = communes.reduce((s, c) => s + (c.benefF || 0), 0);
  const totalH = communes.reduce((s, c) => s + (c.benefH || 0), 0);
  const totalPartners = new Set(communes.flatMap((c) => c.partners)).size;

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return;

    if (!mapInstanceRef.current) {
      mapInstanceRef.current = L.map(el).setView([15.4, -15.6], 7);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Tiles &copy; Esri',
        maxZoom: 17,
      }).addTo(mapInstanceRef.current);
      layerGroupRef.current = L.layerGroup().addTo(mapInstanceRef.current);
    }

    const layerGroup = layerGroupRef.current;
    if (!layerGroup) return;
    layerGroup.clearLayers();

    communes.forEach((c) => {
      const marker = L.circleMarker([c.lat, c.lng], {
        radius: Math.max(8, Math.min(18, 7 + (c.sessionsA3 || 1) * 1.5)),
        color: '#FFFFFF',
        weight: 2,
        fillColor: c.color || '#0D9488',
        fillOpacity: 0.88,
      });
      marker.bindTooltip(`<strong>${c.name}</strong> (${c.dept})`, { direction: 'top' });
      marker.bindPopup(`
        <div style="font-size:12px;line-height:1.4;min-width:200px">
          <div style="font-weight:700;color:#0B2545">${c.name}</div>
          <div style="color:#64748B;font-size:11px">Région ${c.region} · Dépt. ${c.dept}</div>
          <hr style="margin:6px 0"/>
          <div><strong>Activités :</strong> ${c.activities.join(', ') || 'Non renseigné'}</div>
          <div><strong>Séances :</strong> ${c.sessionsA3}</div>
          <div><strong>Bénéficiaires :</strong> ${c.benefPrevusNote || (c.benefF !== null ? `${c.benefF} F / ${c.benefH || 0} H` : 'Non renseigné')}</div>
          <div><strong>Budget :</strong> ${c.budgetCommune ? formatMoney(c.budgetCommune) : c.budgetNote}</div>
        </div>
      `);
      marker.addTo(layerGroup);
    });

    if (!isCustomGeo) {
      const allowedSiteCommunes = new Set(communes.map((c) => c.name));
      OFFICIAL_GEO_SITES.filter(
        (s) => allowedSiteCommunes.has(s.commune) && (filters.activityId === 'ALL' || s.activity === filters.activityId)
      ).forEach((s) => {
        const siteMarker = L.circleMarker([s.lat, s.lng], {
          radius: 5.5,
          color: '#FFFFFF',
          weight: 1.5,
          fillColor: '#312E81',
          fillOpacity: 0.95,
        });
        siteMarker.bindTooltip(`${s.name}`, { direction: 'top' });
        siteMarker.bindPopup(`
          <div style="font-size:12px;line-height:1.4;min-width:210px">
            <div style="font-weight:700;color:#312E81">${s.name}</div>
            <div style="color:#64748B;font-size:11px">${s.commune} · Dépt. ${s.dept} (${s.region})</div>
            <hr style="margin:5px 0"/>
            <div><strong>Activité :</strong> ${s.activity}</div>
            <div>${s.detail}</div>
          </div>
        `);
        siteMarker.addTo(layerGroup);
      });
    }

    if (communes.length > 0 && (isCustomGeo || communes.length < 8)) {
      const bounds = L.latLngBounds(communes.map((c) => [c.lat, c.lng]));
      mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: communes.length === 1 ? 11 : 13 });
    } else if (!isCustomGeo) {
      mapInstanceRef.current.setView([15.4, -15.6], 7);
    }

    setTimeout(() => mapInstanceRef.current?.invalidateSize(), 120);
  }, [communes, filters.activityId, isCustomGeo]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const zoomMap = (preset: 'SENEGAL' | 'DAKAR' | 'PODOR' | 'FIT') => {
    if (!mapInstanceRef.current) return;
    if (preset === 'FIT') {
      if (communes.length > 0) {
        const bounds = L.latLngBounds(communes.map((c) => [c.lat, c.lng]));
        mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
      } else {
        mapInstanceRef.current.setView([14.5, -14.5], 5);
      }
      return;
    }
    if (preset === 'SENEGAL') mapInstanceRef.current.setView([15.4, -15.6], 7);
    if (preset === 'DAKAR') mapInstanceRef.current.setView([14.774, -17.398], 13);
    if (preset === 'PODOR') mapInstanceRef.current.setView([16.068, -13.832], 12);
  };

  const handleCreateCommune = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newDept.trim() || !newRegion.trim()) return;
    const latNum = Number(newLat.replace(',', '.'));
    const lngNum = Number(newLng.replace(',', '.'));
    const fVal = newBenefF.trim() === '' ? null : Number(newBenefF);
    const hVal = newBenefH.trim() === '' ? null : Number(newBenefH);
    const budgetVal = newBudget.trim() === '' ? null : Number(newBudget);

    const commune: GeoCommune = {
      name: newName.trim(),
      dept: newDept.trim(),
      region: newRegion.trim(),
      lat: Number.isFinite(latNum) ? latNum : 14.7167,
      lng: Number.isFinite(lngNum) ? lngNum : -17.4677,
      color: newColor,
      sessionsA3: Math.max(0, Number(newSessions) || 0),
      benefF: fVal !== null && Number.isFinite(fVal) ? fVal : null,
      benefH: hVal !== null && Number.isFinite(hVal) ? hVal : null,
      benefPrevusNote:
        fVal !== null || hVal !== null
          ? `${fVal || 0} F · ${hVal || 0} H`
          : 'Effectif à renseigner',
      activities: newActivitiesText
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter(Boolean),
      partners: newPartnersText
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter(Boolean),
      budgetCommune: budgetVal !== null && Number.isFinite(budgetVal) ? budgetVal : null,
      budgetNote: budgetVal !== null && Number.isFinite(budgetVal) ? formatMoney(budgetVal) : 'Non ventilé',
    };

    onAddCommune(commune);
    setNewName('');
    setNewDept('');
    setNewRegion('');
    setNewSessions('0');
    setNewBenefF('');
    setNewBenefH('');
    setNewBudget('');
    setNewPartnersText('');
    setShowAddForm(false);
  };

  const geoChartConfig = useMemo<ChartConfiguration<'bar'>>(() => {
    return {
      type: 'bar',
      data: {
        labels: communes.map((c) => c.name),
        datasets: [
          { label: 'Femmes / Filles', data: communes.map((c) => c.benefF || 0), backgroundColor: '#0D9488', borderRadius: 4 },
          { label: 'Hommes / Garçons', data: communes.map((c) => c.benefH || 0), backgroundColor: '#134074', borderRadius: 4 },
        ],
      },
      options: {
        scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } },
      },
    };
  }, [communes]);

  const sourceNames = new Set(activeSourceCommunes.map((c) => c.name));
  const missingCommuneActs = activities.filter((a) => !a.zones.some((z) => sourceNames.has(z)) && !a.communeAssignee);

  const baseCommunes = isCustomGeo ? communes : communes.filter((c) => c.name !== 'Mbolo Birane');
  const tableRows = isCustomGeo
    ? baseCommunes
    : baseCommunes.map((c) =>
        c.name === 'Galoya' ? { ...c, name: 'District Sanitaire de Pété', activities: ['VE-001'] } : c
      );

  const deptList = useMemo(() => {
    if (!isCustomGeo) return ['Guédiawaye', 'Dakar', 'Podor'];
    return Array.from(new Set(baseCommunes.map((c) => c.dept)));
  }, [isCustomGeo, baseCommunes]);

  const regionList = useMemo(() => {
    if (!isCustomGeo) return ['Dakar', 'Saint-Louis'];
    return Array.from(new Set(baseCommunes.map((c) => c.region)));
  }, [isCustomGeo, baseCommunes]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="meal-card p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Couverture administrative</div>
          <div className="mt-1.5 text-lg font-bold text-[#0B2545] dark:text-white tabular-nums">
            {regionsSet.size} Régions · {deptsSet.size} Dépts · {communes.length} Zones
          </div>
          <div className="text-xs text-teal-600 mt-1">
            {!isCustomGeo ? 'Cambérène rattachée à Dépt. Dakar' : `${projectName} · Exercice ${activeYear}`}
          </div>
        </div>
        <div className="meal-card p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Séances de terrain / sensibilisation</div>
          <div className="mt-1.5 text-2xl font-bold text-[#0B2545] dark:text-white tabular-nums">
            {totalSessions}{' '}
            <span className="text-xs font-normal text-slate-400">{!isCustomGeo ? '/ 20' : 'séances'}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {!isCustomGeo ? 'Réparties dans 6 communes de Dakar' : 'Cumul des zones actives'}
          </div>
        </div>
        <div className="meal-card p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Bénéficiaires désagrégés (F / H)</div>
          <div className="mt-1.5 text-xl font-bold text-[#0B2545] dark:text-white tabular-nums">
            {totalF} F · {totalH} H
          </div>
          <div className="text-xs text-amber-600 mt-1">
            {!isCustomGeo ? 'Podor : effectif communal non désagrégé' : 'Effectifs documentés par zone'}
          </div>
        </div>
        <div className="meal-card p-4">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Partenaires &amp; acteurs mobilisés</div>
          <div className="mt-1.5 text-2xl font-bold text-[#0B2545] dark:text-white tabular-nums">{totalPartners}</div>
          <div className="text-xs text-slate-500 mt-1">
            {!isCustomGeo ? 'Écoles, centres, mairies, districts, clubs' : 'Partenaires locaux enregistrés'}
          </div>
        </div>
      </div>

      {/* Add Geographic Zone Panel */}
      <div className="meal-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">
              Gestion des zones d’intervention ({activeSourceCommunes.length} enregistrée{activeSourceCommunes.length > 1 ? 's' : ''})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ajoutez ou supprimez des communes/zones géographiques propres à « {projectName} » ({activeYear}) ou importez l’onglet Zones_Geographiques.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowAddForm((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {showAddForm ? <X className="w-3.5 h-3.5" /> : <PlusCircle className="w-3.5 h-3.5" />}
              <span>{showAddForm ? 'Fermer' : '+ Ajouter une zone / commune'}</span>
            </button>
          )}
        </div>

        {canEdit && showAddForm && (
          <form onSubmit={handleCreateCommune} className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Commune / Zone *</span>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="ex. Thiès Nord"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Département *</span>
              <input
                type="text"
                required
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                placeholder="ex. Thiès"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Région *</span>
              <input
                type="text"
                required
                value={newRegion}
                onChange={(e) => setNewRegion(e.target.value)}
                placeholder="ex. Thiès"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Latitude</span>
              <input
                type="text"
                value={newLat}
                onChange={(e) => setNewLat(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Longitude</span>
              <input
                type="text"
                value={newLng}
                onChange={(e) => setNewLng(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Couleur carte</span>
              <select
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              >
                {ZONE_COLORS.map((zc) => (
                  <option key={zc.value} value={zc.value}>
                    {zc.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Séances</span>
              <input
                type="number"
                min={0}
                value={newSessions}
                onChange={(e) => setNewSessions(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Femmes / Filles</span>
              <input
                type="number"
                min={0}
                value={newBenefF}
                onChange={(e) => setNewBenefF(e.target.value)}
                placeholder="ex. 120"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Hommes / Garçons</span>
              <input
                type="number"
                min={0}
                value={newBenefH}
                onChange={(e) => setNewBenefH(e.target.value)}
                placeholder="ex. 80"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Budget zone (FCFA)</span>
              <input
                type="number"
                min={0}
                value={newBudget}
                onChange={(e) => setNewBudget(e.target.value)}
                placeholder="Optionnel"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-600 dark:text-slate-300">IDs Activités</span>
              <input
                type="text"
                value={newActivitiesText}
                onChange={(e) => setNewActivitiesText(e.target.value)}
                placeholder="ex. PRJ-001, PRJ-002"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
              />
            </label>
            <div className="flex items-end gap-2">
              <label className="block space-y-1 flex-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Partenaires</span>
                <input
                  type="text"
                  value={newPartnersText}
                  onChange={(e) => setNewPartnersText(e.target.value)}
                  placeholder="Mairie, Lycée..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </label>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#0B2545] hover:bg-[#134074] text-white font-semibold whitespace-nowrap shrink-0"
              >
                Ajouter
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 meal-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">
                Carte interactive — {projectName} ({activeYear})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {regionsSet.size} Région(s) · {deptsSet.size} Département(s) · {communes.length} Zone(s) affichée(s)
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {!isCustomGeo ? (
                <>
                  <button type="button" onClick={() => zoomMap('SENEGAL')} className="px-2.5 py-1 rounded-lg bg-[#0B2545] text-white text-xs font-semibold whitespace-nowrap shrink-0">
                    Sénégal
                  </button>
                  <button type="button" onClick={() => zoomMap('DAKAR')} className="px-2.5 py-1 rounded-lg bg-[#134074] text-white text-xs font-semibold whitespace-nowrap shrink-0">
                    Dakar / Guédiawaye
                  </button>
                  <button type="button" onClick={() => zoomMap('PODOR')} className="px-2.5 py-1 rounded-lg bg-teal-600 text-white text-xs font-semibold whitespace-nowrap shrink-0">
                    Podor (Saint-Louis)
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => zoomMap('FIT')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B2545] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Recentrer les zones</span>
                </button>
              )}
              {canExport && (
                <button type="button" onClick={() => exportGeoCsv(communes)} className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
                  Export Géo CSV
                </button>
              )}
            </div>
          </div>
          <div ref={mapContainerRef} className="w-full h-96 rounded-lg border border-slate-200 dark:border-slate-700 z-10" />
          {!isCustomGeo ? (
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300 pt-1">
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-[#134074] inline-block" /> Dépt. Guédiawaye (5 communes)</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-[#0D9488] inline-block" /> Dépt. Dakar (Cambérène)</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-[#D97706] inline-block" /> Dépt. Podor (Mbolo Birane, Galoya)</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#312E81] inline-block" /> 11 Sites GPS exacts</span>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
              Les marqueurs circulaires reflètent les coordonnées GPS et le volume d’interventions de chaque zone configurée pour ce projet.
            </div>
          )}
        </div>

        <div className="meal-card p-5 flex flex-col">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-1">Hiérarchie &amp; Zones territoriales</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Cliquez sur une zone pour filtrer le tableau de bord</p>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1 flex-1">
            {communes.length > 0 ? (
              communes.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => onSelectCommuneFilter(c.region, c.dept, c.name)}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div>
                    <div className="font-bold text-[#0B2545] dark:text-white">{c.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Dépt. {c.dept} · {c.region} {c.activities.length > 0 ? `· ${c.activities.join(', ')}` : ''}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-semibold text-teal-700 dark:text-teal-400">
                      {c.sessionsA3 > 0 ? `${c.sessionsA3} séances` : 'Terrain / Suivi'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {c.benefF !== null ? `${c.benefF + (c.benefH || 0)} pers.` : 'Effectif N/D'}
                    </div>
                  </div>
                </button>
              ))
            ) : (
              <div className="p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                Aucune zone géographique définie pour cet exercice. Ajoutez une zone ci-dessus ou importez un onglet Zones_Geographiques.
              </div>
            )}
          </div>
          {!isCustomGeo && (
            <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2 text-xs">
              <div className="p-2.5 rounded-lg bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300">
                <strong>Pôle conjoint Podor :</strong> Mbolo Birane et Galoya (District de Pété) — 38 participants A1 comptabilisés sans double comptage.
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300">
                <strong>Ventilation :</strong> Les budgets A3 (700 k) / A2 (3,375 M) et les 251 participants du Forum A2 restent intercommunaux.
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="meal-card p-5">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-1">Comparaison territoriale</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Bénéficiaires touchés documentés par zone</p>
          {communes.length > 0 ? (
            <ChartCanvas config={geoChartConfig} darkMode={darkMode} />
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              Aucune donnée géographique à tracer.
            </div>
          )}
        </div>

        <div className="lg:col-span-2 meal-card p-5 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Tableau comparatif territorial</h3>
            <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              {(['commune', 'dept', 'region'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setCompareLevel(lvl)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                    compareLevel === lvl ? 'bg-[#0B2545] text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
                  }`}
                >
                  {lvl === 'commune'
                    ? `Par Commune (${tableRows.length})`
                    : lvl === 'dept'
                    ? `Par Département (${deptList.length})`
                    : `Par Région (${regionList.length})`}
                </button>
              ))}
            </div>
          </div>

          {compareLevel === 'commune' && (
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 font-semibold">Commune / Zone</th>
                  <th className="py-2.5 px-3 font-semibold">Département</th>
                  <th className="py-2.5 px-3 font-semibold">Région</th>
                  <th className="py-2.5 px-3 font-semibold">Activités</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Séances</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Touchés (F/H)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Budget identifié</th>
                  {canEdit && <th className="py-2.5 px-3 font-semibold text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tableRows.map((c) => (
                  <tr key={c.name} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2 px-3 font-bold">{c.name}</td>
                    <td className="py-2 px-3">{c.dept}</td>
                    <td className="py-2 px-3">{c.region}</td>
                    <td className="py-2 px-3 font-mono-num">{c.activities.join(', ') || '—'}</td>
                    <td className="py-2 px-3 text-right">{c.sessionsA3}</td>
                    <td className="py-2 px-3 text-right">
                      {c.benefF !== null ? `${c.benefF} F / ${c.benefH || 0} H` : <span className="text-amber-600">Non désagrégé</span>}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num">
                      {c.budgetCommune ? formatMoney(c.budgetCommune) : <span className="text-slate-400">Non ventilé</span>}
                    </td>
                    {canEdit && (
                      <td className="py-2 px-3 text-right">
                        {confirmDeleteName === c.name ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteCommune(c.name);
                                setConfirmDeleteName(null);
                              }}
                              className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-semibold"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteName(null)}
                              className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-[11px]"
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteName(c.name)}
                            className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            title="Supprimer cette zone"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {tableRows.length === 0 && (
                  <tr>
                    <td colSpan={canEdit ? 8 : 7} className="py-6 text-center text-slate-400">
                      Aucune zone géographique configurée.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {compareLevel === 'dept' && (
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 font-semibold">Département</th>
                  <th className="py-2.5 px-3 font-semibold">Région</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Zones</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Séances</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Touchés (F/H)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {deptList.map((d) => {
                  const list = baseCommunes.filter((c) => c.dept === d);
                  return (
                    <tr key={d} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2 px-3 font-bold">{d}</td>
                      <td className="py-2 px-3">{list[0]?.region || (!isCustomGeo ? (d === 'Podor' ? 'Saint-Louis' : 'Dakar') : '—')}</td>
                      <td className="py-2 px-3 text-right">{list.length}</td>
                      <td className="py-2 px-3 text-right">{list.reduce((s, c) => s + c.sessionsA3, 0)}</td>
                      <td className="py-2 px-3 text-right">
                        {list.reduce((s, c) => s + (c.benefF || 0), 0)} F / {list.reduce((s, c) => s + (c.benefH || 0), 0)} H
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {compareLevel === 'region' && (
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead>
                <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 font-semibold">Région</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Zones</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Séances</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Touchés (F/H)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {regionList.map((r) => {
                  const list = baseCommunes.filter((c) => c.region === r);
                  return (
                    <tr key={r} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2 px-3 font-bold">{r}</td>
                      <td className="py-2 px-3 text-right">{list.length}</td>
                      <td className="py-2 px-3 text-right">{list.reduce((s, c) => s + c.sessionsA3, 0)}</td>
                      <td className="py-2 px-3 text-right">
                        {list.reduce((s, c) => s + (c.benefF || 0), 0)} F / {list.reduce((s, c) => s + (c.benefH || 0), 0)} H
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Missing Commune Assignment */}
      <div className="meal-card p-5">
        <h3 className="text-sm font-bold text-[#0B2545] dark:text-white mb-1">Contrôle de rattachement géographique &amp; corrections</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
          Signalement des enregistrements sans commune/zone attribuée (aucune affectation automatique silencieuse)
        </p>
        {missingCommuneActs.length > 0 ? (
          <div className="space-y-2 text-xs">
            {missingCommuneActs.map((a) => (
              <div
                key={a.id}
                className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <strong>{a.id}</strong> ({a.shortTitle}) : zone déclarée « {a.zones.join(', ') || 'non précisée'} » — aucune commune rattachée automatiquement.
                </div>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <select
                      value={assignChoices[a.id] || ''}
                      onChange={(e) => setAssignChoices((prev) => ({ ...prev, [a.id]: e.target.value }))}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                    >
                      <option value="">Choisir une zone...</option>
                      {activeSourceCommunes.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.dept})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!assignChoices[a.id]}
                      onClick={() => assignChoices[a.id] && onAssignCommune(a.id, assignChoices[a.id])}
                      className="px-2.5 py-1 rounded-lg bg-teal-600 disabled:opacity-40 text-white font-semibold"
                    >
                      Rattacher
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs">
            Toutes les activités sont rattachées à au moins une zone géographique active (traçabilité complète).
          </div>
        )}
      </div>
    </div>
  );
};

