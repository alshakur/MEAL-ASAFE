import * as XLSX from 'xlsx';
import { REFERENCE_DATE } from '../data/initialWorkbookData';
import { GeoCommune, MealDataset } from '../types/meal';
import { ComputedMealMetrics, computeStageAvg, formatDateFr, formatMoney } from './auditEngine';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportToExcel(m: ComputedMealMetrics, dataset: MealDataset, projectName = 'ASAFE_MEAL', referenceDate = REFERENCE_DATE) {
  const wb = XLSX.utils.book_new();

  const actRows = m.acts.map((a) => ({
    ID: a.id,
    Code: a.code,
    Activité: a.title,
    'Objectif spécifique': a.objective,
    Zones: a.zones.join(', '),
    Responsable: a.responsableAsafe,
    'Date début': a.dateDebut,
    'Date fin': a.dateFin,
    'Statut ASAFE': a.statusAsafe,
    'Statut Traker': a.statusTracker,
    'Avancement Traker (%)': Math.round(computeStageAvg(a) * 100),
    'Budget Prévu (FCFA)': a.budgetPrevu || 0,
    'Budget Exécuté (FCFA)': a.budgetExecute !== null ? a.budgetExecute : 'Non renseigné',
    'Bénéficiaires prévus': a.beneficiairesPrevus ?? '',
    'Bénéficiaires touchés': a.beneficiairesTouches ?? '',
    Preuve: a.preuve,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(actRows), 'Activites_MEAL');

  const indRows = m.indicators.map((i) => ({
    ID: i.id,
    Activité: i.activityId,
    Niveau: i.level,
    Indicateur: i.label,
    Référence: i.baseline ?? '',
    Cible: i.target ?? 'Sans cible',
    Réalisation: i.realized ?? 'Non renseignée',
    Unité: i.unit,
    Source: i.source,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(indRows), 'Indicateurs_GAR');

  const msRows = dataset.milestones.map((ms) => ({
    ID: ms.id,
    'Mois tableau': ms.monthGroup,
    'Code activité': ms.activityCode,
    Type: ms.label,
    'Date proposée': ms.dateText,
    'Date ISO': ms.isoDate,
    'Livrable / Jalon': ms.deliverable,
    Responsable: ms.owner,
    Zone: ms.zone,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(msRows), 'Jalons_Programmation');

  const journalRows = dataset.journalEntries.map((j) => ({
    Ligne: j.row,
    Date: j.date || 'MANQUANTE',
    Rubrique: j.rubrique,
    'Libellé Rubrique': j.libelleRubrique,
    Bénéficiaire: j.beneficiaire || 'MANQUANT',
    'Libellé Dépense': j.libelleDepense,
    Mode: j.mode,
    'Montant (FCFA)': j.montant,
    Commentaires: j.commentaires,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(journalRows), 'Journal_Depenses');

  const chkRows = dataset.auditChecklist.map((c) => ({
    ID: c.id,
    'Activité ID': c.activityId,
    'Libellé Activité': c.activityLabel,
    'Pièce clé': c.document,
    Statut: c.status,
    Signé: c.signed ? 'Oui' : 'Non',
    Notes: c.notes || '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(chkRows), 'Checklist_Audit');

  if (dataset.customCommunes && dataset.customCommunes.length > 0) {
    const geoRows = dataset.customCommunes.map((g) => ({
      Commune: g.name,
      Département: g.dept,
      Région: g.region,
      Latitude: g.lat,
      Longitude: g.lng,
      Activités: g.activities.join(', '),
      Séances: g.sessionsA3,
      'Femmes / Filles': g.benefF ?? '',
      'Hommes / Garçons': g.benefH ?? '',
      'Budget (FCFA)': g.budgetCommune ?? '',
      Partenaires: g.partners.join(', '),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(geoRows), 'Zones_Geographiques');
  }

  const anomRows = m.audit.anomalies.map((an) => ({
    Sévérité: an.severity,
    Catégorie: an.category,
    Cible: an.target,
    Source: an.source,
    'Exposition (FCFA)': an.financialExposure ?? 0,
    Détail: an.detail,
    Action: an.actionHint || '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(anomRows), 'Audit_Qualite');

  const safeName = projectName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(wb, `${safeName}_MEAL_${referenceDate}.xlsx`);
}

export function downloadExcelTemplate(projectCode = 'PRJ', year = 2027) {
  const wb = XLSX.utils.book_new();
  const sampleId = `${projectCode}-001`;

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      {
        ID: sampleId,
        Code: 'A1',
        Activité: 'Atelier de lancement communautaire',
        'Objectif spécifique': 'Mobiliser les parties prenantes locales',
        Zones: 'Dakar, Guédiawaye',
        Responsable: 'Chargé de programme',
        'Date début': `${year}-02-01`,
        'Date fin': `${year}-02-15`,
        'Statut ASAFE': 'Planifiée',
        'Statut Traker': 'Planifiée',
        'Avancement Traker (%)': 0,
        'Budget Prévu (FCFA)': 1500000,
        'Budget Exécuté (FCFA)': 0,
        'Bénéficiaires prévus': 60,
        'Bénéficiaires touchés': 0,
        Preuve: 'Rapport atelier + liste de présence',
      },
    ]),
    'Activites_MEAL'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      {
        ID: 'IND-01',
        Activité: sampleId,
        Niveau: 'Produit',
        Indicateur: 'Nombre de participants formés',
        Référence: 0,
        Cible: 60,
        Réalisation: 0,
        Unité: 'personnes',
        Source: 'Liste de présence signée',
      },
    ]),
    'Indicateurs_GAR'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      {
        ID: 'JAL-01',
        'Mois tableau': 'FÉVR.',
        'Code activité': 'A1',
        Type: 'Atelier',
        'Date proposée': `15/02/${year}`,
        'Date ISO': `${year}-02-15`,
        'Livrable / Jalon': 'Validation des TdR et tenue de l’atelier',
        Responsable: 'Chargé de programme',
        Zone: 'Dakar',
      },
    ]),
    'Jalons_Programmation'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      {
        Ligne: 1,
        Date: `15/02/${year}`,
        Rubrique: '1.1',
        'Libellé Rubrique': 'Location de salle & logistique',
        Bénéficiaire: 'Prestataire exemple',
        'Libellé Dépense': 'Facture location salle',
        Mode: 'Chèque',
        'Montant (FCFA)': 250000,
        Commentaires: 'CH N° 000123',
      },
    ]),
    'Journal_Depenses'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      {
        ID: 'CHK-01',
        'Activité ID': sampleId,
        'Libellé Activité': `${sampleId} (Lancement)`,
        'Pièce clé': 'Rapport narratif + liste de présence émargée',
        Statut: 'Archivé',
        Signé: 'Oui',
        Notes: '',
      },
    ]),
    'Checklist_Audit'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet([
      {
        Commune: 'Guédiawaye',
        Département: 'Guédiawaye',
        Région: 'Dakar',
        Latitude: 14.776,
        Longitude: -17.391,
        Activités: sampleId,
        Séances: 1,
        'Femmes / Filles': 40,
        'Hommes / Garçons': 20,
        'Budget (FCFA)': 1500000,
        Partenaires: 'Mairie, District sanitaire',
      },
    ]),
    'Zones_Geographiques'
  );

  XLSX.writeFile(wb, `Modele_MultiFeuilles_MEAL_${projectCode}_${year}.xlsx`);
}

export function exportToCsv(m: ComputedMealMetrics) {
  const headers = [
    'ID',
    'Code',
    'Activité',
    'Zones',
    'Statut ASAFE',
    'Statut Traker',
    'Budget prévu',
    'Budget exécuté',
    'Bénéficiaires prévus',
    'Bénéficiaires touchés',
    'Preuve',
  ];
  const lines = [headers.join(';')].concat(
    m.acts.map((a) =>
      [
        a.id,
        a.code,
        `"${(a.shortTitle || '').replace(/"/g, '""')}"`,
        `"${a.zones.join(', ')}"`,
        a.statusAsafe,
        a.statusTracker,
        a.budgetPrevu || 0,
        a.budgetExecute || 0,
        a.beneficiairesPrevus || 0,
        a.beneficiairesTouches || 0,
        `"${(a.preuve || '').replace(/"/g, '""')}"`,
      ].join(';')
    )
  );
  triggerDownload(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }), `ASAFE_Voix_EssentiELLES_${REFERENCE_DATE}.csv`);
}

export function downloadCsvTemplate() {
  const headers = [
    'ID',
    'Activité',
    'Objectif spécifique',
    'Région',
    'Responsable',
    'État d’avancement',
    'Budget prévu',
    'Dépenses exécutées',
    'Bénéficiaires prévus',
    'Bénéficiaires touchés',
    'Éléments de preuve',
  ];
  const sample = [
    'VE-006',
    'Atelier de capitalisation',
    'Capitaliser les acquis du projet',
    'Guédiawaye',
    'Chargé de programme',
    'Planifiée',
    '500000',
    '0',
    '50',
    '0',
    'Rapport de capitalisation',
  ];
  const csv = [headers.join(';'), sample.join(';')].join('\n');
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), 'Modele_Import_ASAFE_MEAL.csv');
}

export function exportGeoCsv(communes: GeoCommune[]) {
  const headers = [
    'Région',
    'Département',
    'Commune',
    'Activités',
    'Séances A3',
    'Femmes/Filles touchées',
    'Garçons touchés',
    'Partenaires mobilisés',
    'Budget identifié (FCFA)',
  ];
  const rows = communes.map((c) =>
    [
      c.region,
      c.dept,
      c.name,
      `"${c.activities.join(', ')}"`,
      c.sessionsA3,
      c.benefF ?? 'Non désagrégé',
      c.benefH ?? 'Non désagrégé',
      c.partners.length,
      c.budgetCommune ?? 'Non ventilé',
    ].join(';')
  );
  triggerDownload(
    new Blob([[headers.join(';'), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' }),
    `ASAFE_Couverture_Geographique_${REFERENCE_DATE}.csv`
  );
}

export function exportIncompleteJournalCsv(dataset: MealDataset) {
  const headers = ['Ligne Excel', 'Rubrique', 'Libellé', 'Date actuelle', 'Bénéficiaire actuel', 'Mode', 'Montant (FCFA)', 'Anomalie', 'Action corrective'];
  const rows = dataset.journalEntries
    .filter((e) => !e.date.trim() || !e.beneficiaire.trim())
    .map((e) => {
      const issue =
        !e.date.trim() && !e.beneficiaire.trim()
          ? 'Sans date ni bénéficiaire'
          : !e.date.trim()
          ? 'Sans date ni réf. chèque'
          : 'Sans bénéficiaire';
      const action =
        e.rubrique === '5.2'
          ? 'Reconstituer date + décharge nominative'
          : e.rubrique.startsWith('S.')
          ? 'Ajouter date paiement + n° chèque + quittance'
          : 'Identifier prestataire / fournisseur';
      return [
        e.row,
        e.rubrique,
        `"${e.libelleRubrique}"`,
        `"${e.date || 'MANQUANTE'}"`,
        `"${e.beneficiaire || 'MANQUANT'}"`,
        e.mode,
        e.montant,
        `"${issue}"`,
        `"${action}"`,
      ].join(';');
    });

  triggerDownload(
    new Blob([[headers.join(';'), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' }),
    `ASAFE_Actions_Correctives_Journal_${REFERENCE_DATE}.csv`
  );
}

export function generateAuditMarkdownExtract(m: ComputedMealMetrics, dataset: MealDataset): string {
  const f = m.financial;
  const forumSigned = dataset.auditChecklist.find((c) => c.id === 'CHK-03')?.signed;

  return `# Extrait d'Audit Qualité & Redevabilité — Projet Voix EssentiELLES (ASAFE 2026)
Date de référence : ${formatDateFr(REFERENCE_DATE)} | Source : ${dataset.meta.sourceName} (${dataset.meta.version})

## 1. Synthèse de scoring & contrôle qualité
- Complétude documentaire : ${m.audit.completenessScore}% (${m.audit.filledValidFields}/${m.audit.totalRequiredFields} champs obligatoires)
- Qualité & cohérence : ${m.audit.qualityScore}% (Pénalité totale : ${m.audit.totalPenalty} pts)
- Anomalies détectées : ${m.audit.anomalies.length} (${m.audit.criticalCount} Critique(s), ${m.audit.majorCount} Majeure(s), ${m.audit.minorCount} Mineure(s))

## 2. Rapprochement financier du Journal des Dépenses (${f.totalEntriesCount} écritures)
- Budget exécutif déclaré : ${formatMoney(f.totalBudgetDeclared)} (Activités ${formatMoney(f.totalActivitiesBudget)} + Staff ${formatMoney(f.totalStaffBudget)})
- Total Journal des dépenses : ${formatMoney(f.totalJournalAmount)} (Écart arithmétique : ${formatMoney(f.globalVariance)})
- Écritures incomplètes : ${f.incompleteEntries.length} lignes pour ${formatMoney(f.incompleteAmount)} (${f.incompleteSharePct}% du budget total)
  - Sans date et sans bénéficiaire : ${f.noDateAndBenef.count} lignes (${formatMoney(f.noDateAndBenef.amount)} — Rubrique ${f.noDateAndBenef.rubriques})
  - Sans date seulement : ${f.noDateOnly.count} lignes (${formatMoney(f.noDateOnly.amount)} — Rubriques ${f.noDateOnly.rubriques})
  - Sans bénéficiaire seulement : ${f.noBenefOnly.count} lignes (${formatMoney(f.noBenefOnly.amount)} — Rubriques ${f.noBenefOnly.rubriques})

## 3. Actions correctives prioritaires avant audit externe
1. Rubriques 5.1 & 5.2 (570 000 FCFA) : renseigner les bénéficiaires et reconstituer les dates des 17 décharges 5.2.
2. Prestataires S.1 & S.2 3e tranche (582 000 FCFA) : ajouter date de paiement, n° de chèque et quittance.
3. Rubrique 3.1 Forum JIF (75 000 FCFA) : identifier le prestataire (sonorisation / chaises VIP).
4. Rapport Forum JIF (VE-003, p.13) : ${forumSigned ? 'Signature validée et archivée.' : 'Apposer la signature formelle p.13 et archiver.'}
5. Cible filles VE-004 (413 / 500 filles, -87) : programmer 3–4 séances complémentaires (feuille de route 2027).`;
}

export function downloadPeriodicReportHtml(htmlBody: string) {
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Rapport MEAL ASAFE 2026</title><style>body{font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:860px;margin:40px auto;line-height:1.55;color:#0F172A;padding:0 20px;} table{width:100%;border-collapse:collapse;margin:16px 0;} th,td{border:1px solid #E2E8F0;padding:8px;text-align:left;font-size:12px;} th{background:#F8FAFC;}</style></head><body>${htmlBody}</body></html>`;
  triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8;' }), `Rapport_MEAL_ASAFE_Voix_EssentiELLES_${REFERENCE_DATE}.html`);
}
