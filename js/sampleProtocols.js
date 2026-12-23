// ============================================================================
// Cadence Clinical · Podium Protocol — Realistic Sample Protocol Workspaces
// Demonstrates the full 5-stage workflow:
// 1. Study Design Engine & Precedent Pressure-Check
// 2. Forced-Decision Comment Adjudication Queue + Countdown to Lock
// 3. Amendment-Proofing Operational Stress Test & Interactive SoA Matrix
// 4. Cross-Document SoA vs. Body & Footnote QC Engine
// 5. 1-Click Publish Blueprint -> Podium Activate
// ============================================================================

window.PP_SAMPLES = (function () {
  function addDays(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function getSampleProtocols() {
    return [
      {
        id: 'proto-onc-301',
        code: 'ONC-301',
        studyName: 'AURORA-3',
        title: 'A Phase III, Randomized, Open-Label Study of B7-H4 Antibody-Drug Conjugate vs. Physician\'s Choice Chemotherapy in 2L+ Recurrent/Metastatic NSCLC',
        version: 'v0.8 (Cross-Functional Review)',
        status: 'In Adjudication',
        phase: 'Phase III',
        therapeuticArea: 'Oncology',
        indication: 'Non-Small Cell Lung Cancer (2L+ Advanced/Metastatic)',
        intervention: 'APEX-301 (B7-H4 Topoisomerase-I ADC) IV Q3W',
        sponsor: 'Apex BioTherapeutics',
        cro: 'Global Clinical Partners',
        medicalLead: 'Dr. Elena Vance, MD',
        opsLead: 'Sarah Chen',
        targetLockDate: addDays(12),
        targetIndIrbDate: addDays(28),
        targetLpiDate: addDays(540),
        sampleSizeN: 420,
        treatmentDurationWeeks: 36,
        targetSites: 65,
        targetCountries: 14,
        plannedCountries: ['United States', 'Canada', 'Germany', 'United Kingdom', 'Spain', 'France', 'Poland', 'Japan', 'South Korea', 'Australia', 'Brazil'],
        controlArm: "Physician's choice docetaxel 75 mg/m2 Q3W",
        primaryEndpoint: 'Progression-Free Survival (PFS) by Blinded Independent Central Review (BICR) per RECIST v1.1 and Overall Survival (OS) dual primary',
        secondaryEndpoints: [
          'Objective Response Rate (ORR) & Duration of Response (DoR) by BICR',
          'Intracranial ORR in patients with baseline brain metastases',
          'Time to Deterioration in EORTC QLQ-C30 / QLQ-LC13 Cough & Dyspnea',
          'PK, anti-drug antibodies (ADA), and B7-H4 IHC expression correlation'
        ],
        operationalRequirements: {
          centralImaging: true,
          coldChainMinus80: true,
          unblindedPharmacist: false,
          specialtyBiopsyLab: true,
          ecoaProDevices: true,
          companionDiagnostic: true
        },
        synopsis: {
          rationale: 'Patients with advanced/metastatic NSCLC who progress after platinum chemotherapy and anti-PD-(L)1 immunotherapy face poor outcomes on standard 2L docetaxel (median PFS ~4.0 months, ORR ~12%). APEX-301 selectively delivers a potent topoisomerase-I payload to B7-H4-expressing NSCLC tumor cells while limiting systemic myelosuppression.',
          studyDesignSummary: 'Global, multicenter, Phase III, randomized (1:1), open-label, active-controlled registrational study stratified by histology (non-squamous vs. squamous), best response to prior PD-(L)1 therapy, and baseline CNS metastases. Includes up to 28-day Screening, Q3W treatment until BICR progression or unacceptable toxicity, End-of-Treatment visit, and Q12W long-term survival follow-up.',
          primaryObjective: 'To demonstrate superior clinical efficacy of APEX-301 compared with docetaxel by Progression-Free Survival (BICR per RECIST v1.1) and Overall Survival (OS).',
          secondaryObjectives: [
            'To evaluate Objective Response Rate (ORR) and Duration of Response (DoR) by BICR per RECIST v1.1.',
            'To assess intracranial antitumor activity (CNS ORR and CNS PFS) in patients with baseline brain metastases.',
            'To evaluate patient-reported lung cancer symptoms and quality of life via EORTC QLQ-C30, QLQ-LC13, and NSCLC-SAQ.',
            'To characterize safety (including adjudicated ILD/pneumonitis), pharmacokinetics (PK), immunogenicity (ADA), and B7-H4 IHC biomarker correlation.'
          ],
          populationSummary: 'Adults (>=18 years) with Stage IIIB/IIIC (inoperable) or Stage IV NSCLC, ECOG PS 0–1, measurable disease per RECIST v1.1, and radiographic progression following 1 prior platinum regimen and 1 prior anti-PD-(L)1 agent.',
          dosingAndArms: 'Arm A (Experimental): APEX-301 IV infusion on Day 1 of each 21-day cycle (Q3W). Arm B (Control): Docetaxel 75 mg/m2 IV infusion on Day 1 of each 21-day cycle (Q3W).',
          statisticalSummary: 'Planned N = 420–440 randomized 1:1 across ~65 sites in 14 countries; familywise two-sided alpha = 0.05 split across dual primary PFS (BICR) and OS in the Intent-to-Treat (ITT) population.',
          vendorAndFeasibilityNotes: [
            'Central Imaging (BICR RFP): Contrast CT/MRI Chest-Abdomen-Pelvis + baseline Brain MRI + High-Resolution Chest CT (ILD surveillance) Q6W through Week 48, then Q9W.',
            'Central Pathology & CDx Lab: Central B7-H4 Ventana IHC assay on FFPE tumor tissue + sparse/serial PK & ADA bioanalytical assay.',
            'Site Pharmacy & Feasibility: Requires calibrated -80°C ultra-low freezer for APEX-301 vials, oncology infusion chair capacity (~6.5h C1D1), and pulmonology consultation access for ILD workup.'
          ]
        },
        designEngine: {
          proposedConcept: 'Randomize 420 2L+ post-platinum/anti-PD-(L)1 NSCLC patients 1:1 to APEX-301 Q3W vs docetaxel, requiring fresh core biopsy for central B7-H4 IHC at screening and PFS single primary endpoint.',
          executiveSummary: 'Across 14 recent registrational 2L+ NSCLC ADC trials (TROPION-Lung01, EVOKE-01, HERTHENA-Lung02), FDA strongly scrutinizes PFS-only benefit without a mature Overall Survival (OS) trend when comparing against docetaxel, and mandatory fresh tissue biopsies in 2L lung cancer historically trigger 25–35% screen-failure/dropout delays.',
          benchmarks: {
            typicalPrimaryEndpoint: 'Dual Primary PFS (BICR, RECIST v1.1) + Overall Survival (OS) with alpha split',
            secondaryAndExploratoryMeasures: [
              'Confirmed ORR & DoR by BICR',
              'CNS PFS / Intracranial ORR (contrast brain MRI)',
              'PROs: NSCLC-SAQ & EORTC QLQ-C30 / LC13 tolerability',
              'ctDNA clearance at Cycle 3 Day 1 + IHC target expression'
            ],
            medianSampleSizeRange: 'N = 420–600 (1:1 randomized, stratified by histology, prior IO response & brain mets)',
            typicalTreatmentAndTotalDuration: 'Treat until progression (~6–9 mo median); 26–32 months FPI-to-Primary OS readout',
            standardControlArm: 'Docetaxel 75 mg/m2 IV Q3W (with optional nintedanib/ramucirumab sensitivity note)'
          },
          approvalPrecedent: [
            {
              programOrDrug: 'Datopotamab deruxtecan — TROPION-Lung01 (Daiichi Sankyo / AstraZeneca)',
              regulatoryOutcome: 'Mixed / Squamous Subgroup Scrutiny',
              primaryEndpointUsed: 'Dual Primary PFS (BICR) + OS',
              durationAndSize: 'N = 604 · ~30 months',
              keyLesson: 'Statistically significant PFS alone did not translate to OS in squamous histology; stratify & power non-squamous vs squamous carefully.'
            },
            {
              programOrDrug: 'Trastuzumab deruxtecan — DESTINY-Lung02 (Daiichi Sankyo)',
              regulatoryOutcome: 'FDA Accelerated Approval',
              primaryEndpointUsed: 'Confirmed ORR by BICR + DoR (with dose optimization 5.4 vs 6.4 mg/kg)',
              durationAndSize: 'N = 152 (Phase II dose-opt) · ~20 months',
              keyLesson: 'Project Optimus dose justification and proactive ILD/pneumonitis monitoring rules were pivotal for FDA sign-off.'
            },
            {
              programOrDrug: 'Sacituzumab govitecan — EVOKE-01 (Gilead)',
              regulatoryOutcome: 'Missed Primary Endpoint (OS)',
              primaryEndpointUsed: 'Overall Survival (OS) single primary',
              durationAndSize: 'N = 603 · ~27 months',
              keyLesson: 'Docetaxel overperformed historical assumptions in prior PD-(L)1 non-responders; stratify by best response to prior anti-PD-(L)1.'
            }
          ],
          pressureCheck: [
            {
              severity: 'critical',
              dimension: 'Primary Endpoint',
              finding: 'Single primary PFS in open-label 2L NSCLC vs docetaxel risks high censoring asymmetry and FDA ODAC pushback without co-primary OS.',
              recommendation: 'Adopt Dual Primary PFS (BICR) + OS (e.g., 0.01 / 0.04 two-sided alpha split) and mandate post-discontinuation survival + scan follow-up.'
            },
            {
              severity: 'critical',
              dimension: 'Eligibility & Enrollment',
              finding: 'Mandating a fresh screening core lung biopsy in frail 2L NSCLC patients routinely causes 30%+ screen failure and 3-week Turnaround Time delays.',
              recommendation: 'Allow archival tumor block/slides (<= 24 months old, minimum 10 unstained slides) with fresh biopsy optional if archival tissue unavailable.'
            },
            {
              severity: 'warning',
              dimension: 'Safety / Project Optimus',
              finding: 'Topoisomerase-I ADCs carry class-level Interstitial Lung Disease (ILD)/pneumonitis risk requiring standardized Grade 1 hold & HRCT workup.',
              recommendation: 'Embed an independent ILD Adjudication Committee and baseline chest HRCT + SpO2 at every Q3W cycle.'
            }
          ],
          precedentTrials: [
            {
              nctId: 'NCT04656652',
              title: 'Study of DS-1062a Versus Docetaxel in Previously Treated Advanced NSCLC (TROPION-Lung01)',
              sponsor: 'Daiichi Sankyo',
              phases: 'PHASE3',
              status: 'COMPLETED',
              enrollmentN: 604,
              startDate: '2021-02',
              completionDate: '2024-03',
              durationMonths: 37,
              interventions: ['Datopotamab deruxtecan (DRUG)', 'Docetaxel (DRUG)'],
              armsSummary: 'Dato-DXd 6.0 mg/kg Q3W vs. Docetaxel 75 mg/m2 Q3W',
              primaryEndpoints: ['Progression-Free Survival by BICR (Up to 24 mo)', 'Overall Survival (Up to 37 mo)'],
              secondaryMeasures: ['ORR by BICR', 'Duration of Response', 'EORTC QLQ-C30 & QLQ-LC13', 'PK & ADA'],
              countriesCount: 22,
              sitesCount: 175
            },
            {
              nctId: 'NCT05089734',
              title: 'Study of Sacituzumab Govitecan Versus Docetaxel in Metastatic NSCLC (EVOKE-01)',
              sponsor: 'Gilead Sciences',
              phases: 'PHASE3',
              status: 'ACTIVE_NOT_RECRUITING',
              enrollmentN: 603,
              startDate: '2021-11',
              completionDate: '2024-06',
              durationMonths: 31,
              interventions: ['Sacituzumab govitecan (DRUG)', 'Docetaxel (DRUG)'],
              armsSummary: 'SG 10 mg/kg D1, D8 Q21d vs. Docetaxel 75 mg/m2 Q21d',
              primaryEndpoints: ['Overall Survival (OS)'],
              secondaryMeasures: ['Investigator PFS', 'ORR', 'NSCLC-SAQ Symptom Score'],
              countriesCount: 21,
              sitesCount: 184
            }
          ]
        },
        decisions: [
          {
            id: 'dec-onc-1',
            title: 'Fresh Core Biopsy Mandatory vs. Archival Tissue Permitted at Screening',
            section: 'Section 5.1 Inclusion Criterion #5',
            category: 'Eligibility',
            priority: 'critical',
            ownerRole: 'Medical Monitor',
            ownerName: 'Dr. Elena Vance',
            ownerEmail: 'e.vance@apexbiotherapeutics.com',
            dueDate: addDays(3),
            status: 'open',
            conflictSummary: 'Translational Medicine requested mandatory fresh screening biopsy for B7-H4 IHC; ClinOps & EU Country Leads warn 40% of sites will refuse or fail 28-day screening window.',
            sourceComments: [
              'Dr. K. Patel (Translational, v0.8.docx): "Need post-IO fresh biopsy to confirm B7-H4 expression has not downregulated."',
              'Sarah Chen (ClinOps, v0.8_Ops.docx): "Mandatory re-biopsy in 2L lung killed enrollment in two competitor trials — adds 18 days to screening and high pneumothorax risk."',
              'Dr. M. Weber (Germany National PI): "BfArM/EC will challenge mandatory invasive lung biopsy if archival tissue exists."'
            ],
            optionA: 'Permit archival tumor tissue (<= 24 months) for enrollment; make fresh screening biopsy optional (incentivized biomarker sub-study, n=60).',
            optionB: 'Keep mandatory fresh core biopsy for all 420 randomized patients.',
            aiRecommendation: 'Approve Option A. Permitting archival tissue cuts projected screen-failure rate from ~38% to ~21% and saves an estimated 4.5 months on LPI while preserving PD biomarker signal via the n=60 sub-study.',
            recommendedChoice: 'optionA',
            ruling: null
          },
          {
            id: 'dec-onc-2',
            title: 'Single Primary PFS vs. Dual Primary PFS + OS Alpha Split',
            section: 'Section 3.1 Objectives & Section 9.1 Sample Size',
            category: 'Statistical',
            priority: 'critical',
            ownerRole: 'Biostatistics',
            ownerName: 'Dr. Victor Lin',
            ownerEmail: 'v.lin@apexbiotherapeutics.com',
            dueDate: addDays(5),
            status: 'open',
            conflictSummary: 'Synopsis currently states PFS single primary (N=420), while Regulatory flagged FDA Type B feedback requesting OS co-primary or formal hierarchical OS powering.',
            sourceComments: [
              'R. Alvarez (Regulatory): "FDA Type B minutes explicitly warned open-label PFS vs docetaxel requires robust OS alpha allocation."',
              'Dr. Victor Lin (Biostats): "Can split two-sided alpha 0.01 PFS / 0.04 OS with alpha recycling at N=440 without delaying primary PFS readout."'
            ],
            optionA: 'Adopt Dual Primary PFS (alpha=0.01) + OS (alpha=0.04) with graphical alpha recycling and harmonize sample size at N=440.',
            optionB: 'Retain PFS single primary at N=420 with OS as key secondary.',
            aiRecommendation: 'Approve Option A. Directly satisfies FDA Type B feedback while keeping early PFS readout intact with only +20 patients.',
            recommendedChoice: 'optionA',
            ruling: null
          },
          {
            id: 'dec-onc-3',
            title: 'Treated, Stable Brain Metastases Washout Window (7 Days vs. 28 Days Post-SRS)',
            section: 'Section 5.2 Exclusion Criterion #4',
            category: 'Eligibility',
            priority: 'high',
            ownerRole: 'Safety / PV',
            ownerName: 'Dr. Hannah Brooks',
            ownerEmail: 'h.brooks@apexbiotherapeutics.com',
            dueDate: addDays(6),
            status: 'open',
            conflictSummary: 'Draft requires 28 days steroid-free post-radiotherapy; Investigators note stereotactic radiosurgery (SRS) patients are clinically stable within 7–14 days.',
            sourceComments: [
              'US Steering Committee: "35% of 2L NSCLC patients have CNS mets treated with SRS — a 28-day wait forces rapid systemic progression before C1D1."',
              'Dr. H. Brooks (Safety): "Fine with >=7 days post-SRS and >=14 days post-WBRT provided neurologic stability and <=10 mg/day prednisone equivalent."'
            ],
            optionA: 'Allow >= 7 days post-SRS (or >= 14 days post-WBRT) if neurologically stable and on <= 10 mg/day prednisone equivalent.',
            optionB: 'Keep flat 28-day post-radiation washout and zero corticosteroids.',
            aiRecommendation: 'Approve Option A. Aligns with FDA Oncology CNS Metastases Guidance and expands eligible patient pool by ~18%.',
            recommendedChoice: 'optionA',
            ruling: null
          },
          {
            id: 'dec-onc-4',
            title: ' Tumor Assessment Scan Cadence After Week 24 (Q6W vs. Q9W)',
            section: 'Section 1.3 SoA & Section 8.1.1 Imaging',
            category: 'Schedule of Activities',
            priority: 'medium',
            ownerRole: 'Clinical Operations',
            ownerName: 'Sarah Chen',
            ownerEmail: 's.chen@apexbiotherapeutics.com',
            dueDate: addDays(-1),
            status: 'resolved',
            conflictSummary: 'Resolved discrepancy on long-term CT/MRI frequency to match docetaxel arm symmetrically.',
            sourceComments: ['BICR Vendor: "Both arms must follow identical calendar-based scan schedule regardless of cycle delays to prevent PFS assessment-time bias."'],
            optionA: 'Calendar-based Q6W (+/-7d) through Week 48, then Q9W (+/-7d) thereafter in both arms.',
            optionB: 'Q6W indefinitely until progression.',
            aiRecommendation: 'Option A reduces late-stage patient/radiation burden while preserving symmetric BICR sensitivity through median PFS.',
            recommendedChoice: 'optionA',
            ruling: {
              chosen: 'optionA',
              finalText: 'Calendar-based Q6W (+/-7d) through Week 48, then Q9W (+/-7d) thereafter in both arms.',
              rationale: 'Approved in Steering Call — prevents BICR assessment bias and lowers site imaging burden.',
              decidedBy: 'Sarah Chen (ClinOps) & Dr. Victor Lin (Biostats)',
              decidedAt: addDays(-2)
            }
          }
        ],
        eligibility: {
          inclusion: [
            '1. Age >= 18 years with histologically or cytologically confirmed Stage IIIB/IIIC (inoperable) or Stage IV NSCLC.',
            '2. Documented radiographic disease progression on or after 1 prior platinum-based chemotherapy AND 1 prior anti-PD-(L)1 therapy (concurrently or sequentially).',
            '3. Measurable disease per RECIST v1.1 by BICR.',
            '4. ECOG Performance Status 0 or 1.',
            '5. [CONTESTED] Mandatory fresh core needle tumor biopsy during 28-day Screening for central B7-H4 IHC testing.'
          ],
          exclusion: [
            '1. Actionable EGFR, ALK, or ROS1 genomic alterations with available approved targeted therapy (unless progressed on targeted TKI).',
            '2. History of (non-infectious) Interstitial Lung Disease (ILD)/pneumonitis requiring steroids, or current suspected ILD on screening chest HRCT.',
            '3. Prior treatment with docetaxel or any topoisomerase-I inhibitor payload ADC.',
            '4. [CONTESTED] CNS metastases unless treated and off all steroids for >= 28 days prior to randomization.',
            '5. QTcF > 470 ms on triplicate 12-lead ECG or LVEF < 50% by ECHO/MUGA.',
            '6. Washout from prior systemic anticancer therapy < 28 days (or 5 half-lives, whichever is longer).'
          ]
        },
        soa: {
          visits: [
            { id: 'v_scr', label: 'Screening', window: 'Day -28 to -1', patientHours: 5.5, bloodMl: 48 },
            { id: 'v_c1d1', label: 'C1D1', window: 'Day 1', patientHours: 6.5, bloodMl: 42 },
            { id: 'v_c1d8', label: 'C1D8', window: 'Day 8 (+/-2d)', patientHours: 2.0, bloodMl: 18 },
            { id: 'v_c2d1', label: 'C2D1', window: 'Day 22 (+/-3d)', patientHours: 4.5, bloodMl: 30 },
            { id: 'v_w6', label: 'Week 6 Scan', window: 'Day 42 (+/-7d)', patientHours: 3.0, bloodMl: 12 },
            { id: 'v_c3plus', label: 'C3+ D1 (Q3W)', window: 'Q21d (+/-3d)', patientHours: 4.0, bloodMl: 24 },
            { id: 'v_eot', label: 'End of Tx', window: '+7d of disc.', patientHours: 3.5, bloodMl: 32 }
          ],
          rows: [
            { proc: 'Informed Consent & Eligibility', category: 'Admin', cells: ['X', '', '', '', '', '', ''], footnote: '' },
            { proc: 'Physical Exam, Vital Signs & SpO2', category: 'Safety', cells: ['X', 'X', 'X', 'X', '', 'X', 'X'], footnote: 'a' },
            { proc: '12-Lead Triplicate ECG', category: 'Safety', cells: ['X', 'X', '', 'X', '', 'X', 'X'], footnote: 'b' },
            { proc: 'Hematology, Chemistry & Coagulation', category: 'Central Lab', cells: ['X', 'X', 'X', 'X', '', 'X', 'X'], footnote: '' },
            { proc: 'Tumor Biopsy (B7-H4 IHC)', category: 'Biomarker', cells: ['X', '', '', '', 'X', '', ''], footnote: 'c' },
            { proc: 'PK & Anti-Drug Antibody (ADA) Blood', category: 'PK / Immunogenicity', cells: ['', 'X', 'X', 'X', '', 'X', 'X'], footnote: 'e' },
            { proc: 'CT / MRI Chest-Abdomen-Pelvis + Brain MRI', category: 'Central Imaging', cells: ['X', '', '', '', 'X', 'Q6W', 'X'], footnote: 'd' },
            { proc: 'High-Resolution Chest CT (ILD Surveillance)', category: 'Safety', cells: ['X', '', '', '', 'X', 'Q6W', 'X'], footnote: 'd' },
            { proc: 'EORTC QLQ-C30 & NSCLC-SAQ ePRO', category: 'PRO / eCOA', cells: ['X', 'X', '', 'X', '', 'X', 'X'], footnote: '' },
            { proc: 'IV Study Drug / Docetaxel Infusion', category: 'IP Dosing', cells: ['', 'X', '', 'X', '', 'X', ''], footnote: '' }
          ],
          footnotes: {
            a: 'Pulse oximetry (SpO2) at rest required pre-dose at every cycle to screen for subclinical ILD.',
            b: 'Triplicate ECG pre-dose and 30 min (+/-10 min) post-end of infusion at C1D1 and C2D1; single ECG C3+.',
            c: 'Screening tissue required; on-treatment biopsy marked at Week 6 in SoA [NOTE: Body Section 8.1.4 states Week 9 / C4D1].',
            d: 'Calendar-based Q6W (+/-7d) from randomization regardless of dose delays through Week 48, then Q9W.'
          }
        },
        stressTest: {
          amendmentRiskScore: 68,
          riskRating: 'High (3 Pre-Lock Fixes Recommended)',
          executiveTakeaway: 'Two eligibility rules (mandatory fresh core lung biopsy and 28-day "whichever is longer" antibody washout) plus a 6.5-hour C1D1 visit drive high screen-failure and coordinator burden risk.',
          findings: [
            {
              id: 'st_1',
              severity: 'critical',
              type: 'Screen-Failure Trap',
              targetRef: 'Inclusion #5 — Mandatory Fresh Core Biopsy',
              issue: 'Requiring invasive fresh core biopsy during 28-day screening in 2L NSCLC causes ~32% screen-fail/insufficient tissue and pushes screening past 28 days.',
              impactEstimate: '+4.5 months delay to LPI; high Amendment 1 probability within 6 months of FPI',
              mitigation: 'Accept archival FFPE tissue (<=24 months) and move fresh biopsy to optional consented sub-study.'
            },
            {
              id: 'st_2',
              severity: 'critical',
              type: 'Screen-Failure Trap',
              targetRef: 'Exclusion #6 — "28 days or 5 half-lives, whichever is longer"',
              issue: 'Anti-PD-(L)1 mAbs (pembrolizumab t1/2 ~25 days) would require a 125-day (4+ month!) washout under "whichever is longer" — unintentional wording trap!',
              impactEstimate: 'Disqualifies ~85% of post-IO NSCLC patients unless corrected to "whichever is SHORTER"',
              mitigation: 'Change Exclusion #6 to "21 days or 5 half-lives, whichever is SHORTER, prior to randomization."'
            },
            {
              id: 'st_3',
              severity: 'warning',
              type: 'Site Coordinator Burden',
              targetRef: 'SoA — C1D1 (6.5 hrs, 42 mL blood + pre/post triplicate ECG + ePRO + IV)',
              issue: 'Stacking baseline labs, ePROs, pre-dose triplicate ECG, 90-min IV infusion, post-EOI PK & triplicate ECG on C1D1 strains oncology infusion chair scheduling.',
              impactEstimate: 'High minor protocol deviation rate on post-infusion ECG/PK time windows',
              mitigation: 'Allow C1D1 safety labs & ePROs within 72 hours prior to C1D1 infusion.'
            }
          ]
        },
        qcChecks: {
          qcReadinessPct: 76,
          summary: '4 cross-document discrepancies detected between Synopsis, Schedule of Activities (SoA), and Protocol Body sections.',
          checks: [
            {
              id: 'qc_1',
              severity: 'error',
              category: 'Synopsis vs. Body',
              locationA: 'Synopsis — Sample Size (N = 420)',
              locationB: 'Section 9.1 Statistical Determination (N = 400)',
              discrepancy: 'Synopsis specifies 420 randomized patients (210/arm), whereas Section 9.1 power calculation states 400 patients (200/arm) for 290 PFS events.',
              suggestedFix: 'Harmonize both Synopsis and Section 9.1 to exact locked N (e.g., N = 440 if Dual Primary PFS+OS is approved in Decision #2).',
              resolved: false
            },
            {
              id: 'qc_2',
              severity: 'error',
              category: 'SoA vs. Body Mismatch',
              locationA: 'Section 1.3 SoA Table — Tumor Biopsy marked at Week 6',
              locationB: 'Section 8.1.4 Biomarker Assessments — states Cycle 4 Day 1 (Week 9)',
              discrepancy: 'On-treatment tumor biopsy is checked under "Week 6 Scan" column in the SoA table, but Section 8.1.4 text instructs collection at Cycle 4 Day 1 (Week 9).',
              suggestedFix: 'Align SoA column and Section 8.1.4 to Week 6 (+/-7 days) to coincide with first RECIST tumor scan.',
              resolved: false
            },
            {
              id: 'qc_3',
              severity: 'error',
              category: 'Footnote Integrity',
              locationA: 'Section 1.3 SoA — PK & ADA Row references Footnote "e"',
              locationB: 'SoA Footnotes List (only defines a, b, c, d)',
              discrepancy: 'Orphaned footnote reference "e" on the PK & Anti-Drug Antibody row — Footnote "e" was deleted from the legend below the table.',
              suggestedFix: 'Restore Footnote e: "PK samples collected pre-dose and 0.5h, 2h, and 6h post-EOI on C1D1; pre-dose trough only at C2D1, C3D1, C5D1, and EOT."',
              resolved: false
            },
            {
              id: 'qc_4',
              severity: 'warning',
              category: 'Units & Windows',
              locationA: 'Section 6.1 IP Storage (-80°C to -60°C)',
              locationB: 'Section 6.4 Pharmacy Preparation (-20°C freezer mentioned)',
              discrepancy: 'Conflicting frozen storage temperature ranges between Section 6.1 (-80°C ultra-low) and Section 6.4 (-20°C).',
              suggestedFix: 'Confirm CMC stability spec (-80°C +/- 10°C) in both sections and defer thaw steps to Pharmacy Manual.',
              resolved: false
            },
            {
              id: 'qc_5',
              severity: 'pass',
              category: 'ICH M11 Structure & Formatting',
              locationA: 'Sections 1–10',
              locationB: 'ICH M11 CeSHarP Template',
              discrepancy: 'All mandatory ICH M11 section headings, abbreviation table, and SAE 24-hour reporting windows are present and consistent.',
              suggestedFix: 'Pass — no action required.',
              resolved: true
            }
          ]
        }
      },
      {
        id: 'proto-imm-204',
        code: 'IMM-204',
        studyName: 'CLARITY-UC',
        title: 'A Phase IIb, Randomized, Double-Blind, Placebo-Controlled Dose-Ranging Study of Oral Selective TL1A/RIPK1 Modulator in Moderate-to-Severe Ulcerative Colitis',
        version: 'v0.9 (Pre-Lock Final QC)',
        status: 'Pre-Lock QC',
        phase: 'Phase IIb',
        therapeuticArea: 'Immunology',
        indication: 'Moderate-to-Severe Active Ulcerative Colitis',
        intervention: 'BHZ-204 Oral Tablet QD (3 Dose Arms vs. Placebo)',
        sponsor: 'BioHorizon Immunology',
        cro: 'Global Clinical Partners',
        medicalLead: 'Dr. Marcus Sterling, MD',
        opsLead: 'David Nader',
        targetLockDate: addDays(7),
        targetIndIrbDate: addDays(21),
        targetLpiDate: addDays(420),
        sampleSizeN: 240,
        treatmentDurationWeeks: 12,
        targetSites: 55,
        targetCountries: 12,
        plannedCountries: ['United States', 'Canada', 'Poland', 'Ukraine', 'Germany', 'Czechia', 'Hungary', 'Spain', 'United Kingdom', 'Italy'],
        controlArm: 'Matching Oral Placebo QD (1:1:1:1 across Low, Mid, High BHZ-204 + Placebo)',
        primaryEndpoint: 'Clinical Remission at Week 12 per Modified Mayo Score (MMS: Stool Frequency <=1, Rectal Bleeding = 0, Centrally Read Endoscopic Subscore <=1)',
        secondaryEndpoints: [
          'Endoscopic Improvement (Mayo Endoscopic Subscore <= 1 without friability) at Week 12',
          'Histologic-Endoscopic Mucosal Improvement (HEMI: Geboes <= 3.1 + MES <= 1) at Week 12',
          'Symptomatic Remission at Weeks 2, 4, and 8 + Fecal Calprotectin change',
          '40-Week Open-Label / Maintenance Extension durability'
        ],
        operationalRequirements: {
          centralImaging: true,
          coldChainMinus80: false,
          unblindedPharmacist: false,
          specialtyBiopsyLab: true,
          ecoaProDevices: true,
          companionDiagnostic: true
        },
        synopsis: {
          rationale: 'Despite advanced biologics and JAK inhibitors, over half of patients with moderate-to-severe active ulcerative colitis fail to achieve durable mucosal healing. BHZ-204 is a first-in-class oral selective TL1A/RIPK1 modulator targeting both mucosal inflammation and fibrotic remodeling.',
          studyDesignSummary: 'Phase IIb, randomized (1:1:1:1), double-blind, placebo-controlled, 12-week induction dose-ranging study followed by a 40-week active maintenance extension. Stratified by prior biologic/JAK exposure and baseline corticosteroid use.',
          primaryObjective: 'To evaluate the dose-response relationship and efficacy of three oral QD doses of BHZ-204 versus placebo on Clinical Remission at Week 12 using the 3-component Modified Mayo Score (MMS).',
          secondaryObjectives: [
            'To evaluate Endoscopic Improvement (Mayo Endoscopic Subscore <= 1 without friability) at Week 12.',
            'To assess Histologic-Endoscopic Mucosal Improvement (HEMI) via central Geboes scoring at Week 12.',
            'To evaluate early symptomatic remission, bowel urgency NRS daily eDiary improvement, and fecal calprotectin / hsCRP biomarker dynamics.',
            'To characterize 12-week induction and 40-week extension safety, tolerability, and population PK.'
          ],
          populationSummary: 'Adults 18–75 years with confirmed moderate-to-severe active Ulcerative Colitis (>=3 months duration, Modified Mayo Score 5–9, centrally read Endoscopic Subscore >=2) with inadequate response, loss of response, or intolerance to conventional or advanced UC therapy.',
          dosingAndArms: '4 Parallel Oral QD Arms (1:1:1:1, n=60/arm): BHZ-204 Low Dose QD, BHZ-204 Mid Dose QD, BHZ-204 High Dose QD, or Matching Placebo Tablet QD for 12 weeks.',
          statisticalSummary: 'Planned N = 240 randomized across ~55 IBD sites in 12 countries; Multiple Comparison Procedure-Modeling (MCP-Mod) + pairwise comparisons provide >85% power to detect a >=20% remission delta over placebo.',
          vendorAndFeasibilityNotes: [
            'Central Endoscopy Reading Vendor: High-definition video colonoscopy/flexible sigmoidoscopy upload with <=5-business-day central read turnaround at Screening and Week 12.',
            'Central GI Histopathology & Biomarker Lab: Mucosal biopsy formalin kits (Geboes/Robarts scoring), Fecal Calprotectin home/site collection kits, and TL1A companion biomarker blood tubes.',
            'eCOA / Patient Diary Vendor: Provisioned smartphone/BYOD daily eDiary capturing Stool Frequency, Rectal Bleeding, and Bowel Urgency NRS (7-day run-in required prior to randomization).'
          ]
        },
        designEngine: {
          proposedConcept: '12-week 4-arm dose-ranging induction study (N=240) in biologic/advanced-therapy-naive and experienced UC with centrally read endoscopy.',
          executiveSummary: 'FDA 2022 Ulcerative Colitis Guidance establishes Modified Mayo Score (MMS, excluding Physician Global Assessment) at Week 12 with dual blinded central endoscopy reading as the gold-standard Phase IIb/III endpoint.',
          benchmarks: {
            typicalPrimaryEndpoint: 'Clinical Remission per 3-component Modified Mayo Score (MMS) at Week 12',
            secondaryAndExploratoryMeasures: ['Endoscopic Improvement (MES <=1)', 'HEMI (Geboes/Robarts histopathology)', 'Bowel Urgency NRS eDiary', 'Fecal Calprotectin & hsCRP'],
            medianSampleSizeRange: 'N = 200–280 across 4 arms (~60/arm gives >85% power for ~20% delta vs 8–10% placebo)',
            typicalTreatmentAndTotalDuration: '12-week induction + 40-week maintenance extension (~18–22 months total)',
            standardControlArm: 'Placebo QD on stable background oral 5-ASA / <=20 mg/day prednisone (mandatory taper after W12)'
          },
          approvalPrecedent: [
            {
              programOrDrug: 'Tulisokibart — ARTEMIS-UC (Prometheus / Merck)',
              regulatoryOutcome: 'Registrational Positive -> Phase III',
              primaryEndpointUsed: 'Clinical Remission (Modified Mayo Score) at Week 12',
              durationAndSize: 'N = 178 · ~19 months',
              keyLesson: 'Central video endoscopy turnaround time (<=5 business days) is critical so sites do not miss the randomization window.'
            },
            {
              programOrDrug: 'Etrasimod — ELEVATE UC 12 & 52 (Pfizer)',
              regulatoryOutcome: 'FDA & EMA Approved',
              primaryEndpointUsed: 'Clinical Remission per Modified Mayo Score at Week 12 & Week 52',
              durationAndSize: 'N = 354 (ELEVATE 12) · ~21 months',
              keyLesson: '7-day baseline eDiary compliance gate (>=4 of 7 days prior to endoscopy bowel prep) prevented missing baseline stool/bleeding scores.'
            }
          ],
          pressureCheck: [
            {
              severity: 'warning',
              dimension: 'Central Endoscopy Turnaround',
              finding: 'Bowel prep distorts stool frequency for 48h before and after colonoscopy; many UC protocols mis-time the 7-day MMS eDiary window.',
              recommendation: 'Explicitly mandate calculating MMS from the most recent 7 days of eDiary entries PRIOR to starting bowel preparation.'
            }
          ],
          precedentTrials: []
        },
        decisions: [
          {
            id: 'dec-imm-1',
            title: 'Cap Prior Advanced Therapy Failures at <=2 vs. <=3 Classes',
            section: 'Section 5.1 Inclusion #4 & Stratification',
            category: 'Eligibility',
            priority: 'high',
            ownerRole: 'Medical Monitor',
            ownerName: 'Dr. Marcus Sterling',
            ownerEmail: 'm.sterling@biohorizon.com',
            dueDate: addDays(4),
            status: 'open',
            conflictSummary: 'US Academic PIs see heavily refractory 3L/4L UC patients; Biostats warns >50% refractory patients could compress effect size at Low dose.',
            sourceComments: ['US PI Advisory Board: "Capping at <=2 advanced therapies excludes half of US referral center patients."'],
            optionA: 'Allow up to 3 prior advanced therapy mechanisms, but cap >=2 prior failures at <=45% of randomized cohort via IRT.',
            optionB: 'Strict exclusion of >2 prior advanced therapies.',
            aiRecommendation: 'Approve Option A. IRT capping protects statistical power while keeping US/Western EU referral sites enrolling briskly.',
            recommendedChoice: 'optionA',
            ruling: null
          }
        ],
        eligibility: {
          inclusion: [
            '1. Adults 18–75 years with diagnosis of Ulcerative Colitis >= 3 months prior to Screening.',
            '2. Moderate-to-severe active UC defined as Modified Mayo Score 5 to 9, including Rectal Bleeding >= 1 and Centrally Read Endoscopic Subscore >= 2.'
          ],
          exclusion: [
            '1. Crohn\'s disease, indeterminate colitis, or fulminant colitis / toxic megacolon.',
            '2. Oral corticosteroids > 20 mg/day prednisone equivalent or dose change within 14 days prior to baseline.'
          ]
        },
        soa: {
          visits: [
            { id: 'v_scr', label: 'Screening', window: 'Day -28 to -1', patientHours: 4.5, bloodMl: 34 },
            { id: 'v_w0', label: 'Week 0 (Rand)', window: 'Day 1', patientHours: 2.5, bloodMl: 26 },
            { id: 'v_w4', label: 'Week 4', window: 'Day 28 (+/-3d)', patientHours: 2.0, bloodMl: 20 },
            { id: 'v_w8', label: 'Week 8', window: 'Day 56 (+/-3d)', patientHours: 2.0, bloodMl: 20 },
            { id: 'v_w12', label: 'Week 12 (Prim)', window: 'Day 84 (+/-5d)', patientHours: 4.5, bloodMl: 34 }
          ],
          rows: [
            { proc: 'Daily eDiary (Stool Freq, Rectal Bleeding, Urgency)', category: 'eCOA', cells: ['Daily', 'Daily', 'Daily', 'Daily', 'Daily'], footnote: 'a' },
            { proc: 'Flexible Sigmoidoscopy / Colonoscopy + Mucosal Biopsy', category: 'Central Endoscopy', cells: ['X', '', '', '', 'X'], footnote: 'b' },
            { proc: 'Fecal Calprotectin & Central Safety Labs', category: 'Central Lab', cells: ['X', 'X', 'X', 'X', 'X'], footnote: '' }
          ],
          footnotes: {
            a: 'Baseline MMS scored from last 7 valid days prior to starting colonoscopy bowel preparation.',
            b: 'Video recorded and uploaded within 24h for dual-reader central adjudication.'
          }
        },
        stressTest: {
          amendmentRiskScore: 28,
          riskRating: 'Low-Moderate',
          executiveTakeaway: 'Clean 12-week induction design; main operational gate is central endoscopy video upload + 5-day central read SLA within the 28-day screening window.',
          findings: []
        },
        qcChecks: {
          qcReadinessPct: 94,
          summary: '1 minor visit window formatting warning between Synopsis and SoA.',
          checks: [
            {
              id: 'qc_imm_1',
              severity: 'warning',
              category: 'Units & Windows',
              locationA: 'Synopsis — Week 12 Visit',
              locationB: 'SoA — Week 12 (+/-5 days)',
              discrepancy: 'Synopsis lists Week 12 window as +/-3 days while SoA allows +/-5 days for endoscopy scheduling.',
              suggestedFix: 'Update Synopsis to +/-5 days to give GI endoscopy suites realistic scheduling flexibility.',
              resolved: false
            }
          ]
        }
      },
      {
        id: 'proto-crd-405',
        code: 'CRD-405',
        studyName: 'VALOR-HF',
        title: 'VALOR-HF: Phase III Randomized, Double-Blind, Placebo-Controlled Outcomes Study of Selective Cardiac Myosin Modulator VGC-405 in Chronic Heart Failure (HFrEF)',
        version: 'v2.0 (Final Locked Blueprint)',
        status: 'Locked Blueprint',
        phase: 'Phase III',
        therapeuticArea: 'Cardiovascular / Heart Failure',
        indication: 'Symptomatic Chronic Heart Failure with Reduced Ejection Fraction (HFrEF, LVEF <=40%)',
        intervention: 'VGC-405 Oral Tablet (25 mg -> 50 mg BID Echo/PK Guided Titration) + GDMT',
        sponsor: 'Vanguard Cardiometabolics, Inc.',
        cro: 'Catalyst Cardiovascular CRO',
        medicalLead: 'Dr. Marcus Vance, MD',
        opsLead: 'Maya Lin',
        targetLockDate: addDays(5),
        targetIndIrbDate: addDays(18),
        targetLpiDate: addDays(540),
        sampleSizeN: 680,
        treatmentDurationWeeks: 96,
        targetSites: 42,
        targetCountries: 4,
        plannedCountries: ['United States', 'Canada', 'United Kingdom', 'Netherlands'],
        controlArm: 'Matching Oral Placebo BID + Stable Background 4-Pillar GDMT (1:1 Stratified)',
        primaryEndpoint: 'Time to First CEC-Adjudicated Cardiovascular Death or Worsening Heart Failure Event (HF Hospitalization or Urgent IV Diuretic HF Visit)',
        secondaryEndpoints: [
          'Change from Baseline to Week 24 in KCCQ Total Symptom Score (KCCQ-TSS)',
          'Change from Baseline to Week 24 in Core Lab LV End-Systolic Volume Index (LVESVi)',
          'Time to Cardiovascular Death',
          'Total (First + Recurrent) HF Hospitalizations and CV Death (Lin-Wei-Yang-Ying Joint Model)'
        ],
        operationalRequirements: {
          centralImaging: true,
          coldChainMinus80: false,
          unblindedPharmacist: false,
          specialtyBiopsyLab: false,
          ecoaProDevices: true,
          companionDiagnostic: false
        },
        synopsis: {
          rationale: 'Patients with chronic HFrEF (LVEF <=40%) remain at high residual risk of CV death and recurrent hospitalization despite 4-pillar GDMT. VGC-405 directly augments cardiac sarcomere contractility without raising intracellular calcium or myocardial oxygen demand.',
          studyDesignSummary: 'Event-driven, randomized (1:1), double-blind, placebo-controlled Phase III outcomes study across 42 sites (N=680; 210 adjudicated primary events). Includes blinded Week 2/Week 6 trough PK + Core Lab LVEF IRT titration.',
          primaryObjective: 'To demonstrate superiority of VGC-405 + GDMT compared with placebo + GDMT on time to first CEC-adjudicated CV death or worsening HF event.',
          secondaryObjectives: [
            'To assess improvement in KCCQ-TSS patient-reported HF symptoms at Week 24.',
            'To evaluate reverse ventricular remodeling (LVESVi & LVEF by Echo Core Lab) at Week 24.',
            'To evaluate recurrent HF hospitalizations and all-cause mortality.'
          ],
          populationSummary: 'Adults >=18 years with NYHA Class II–IV chronic HFrEF (LVEF <=40% by Echo Core Lab) and elevated NT-proBNP (>=600 pg/mL sinus rhythm; >=1200 pg/mL in atrial fibrillation) on stable GDMT >=4 weeks.',
          dosingAndArms: 'Arm A: VGC-405 25 mg BID starting dose, titrated via blinded IRT at Week 6 to 50 mg BID if Week 2 trough <750 ng/mL and LVEF stable. Arm B: Matching Placebo BID with sham IRT titration.',
          statisticalSummary: 'Event-driven target of 210 CEC-adjudicated primary endpoints across N=680 provides 90% power to detect HR = 0.64 (2-sided alpha = 0.05) with 1 interim DMC futility/efficacy review at 65% information.',
          vendorAndFeasibilityNotes: [
            'Echocardiography Core Lab: Mandatory phantom scan + sonographer certification pre-SIV; <=72h LVEF confirmation at Screening & Week 2.',
            'Clinical Events Committee (CEC): Blinded cardiologist adjudication of all deaths, HF hospitalizations, and urgent IV diuretic visits.',
            'Bioanalytical PK + IRT Integration: Automated HL7 trough concentration feed driving Week 6 blinded wallet assignment.'
          ]
        },
        designEngine: {
          proposedConcept: 'Event-driven Phase III HFrEF CV outcomes & KCCQ symptom study with blinded PK/Echo-guided titration on top of contemporary SGLT2i/ARNI GDMT.',
          executiveSummary: 'Aligns directly with FDA 2019 Heart Failure Treatment Guidance and GALACTIC-HF / VICTORIA registrational precedent by combining CEC-adjudicated CV Death + Worsening HF (including urgent IV diuretic clinic/ED visits) with hierarchical KCCQ-TSS testing.',
          benchmarks: {
            typicalPrimaryEndpoint: 'Time to First CEC-Adjudicated CV Death or Worsening HF Event (HFH + Urgent HF Visit)',
            secondaryAndExploratoryMeasures: ['KCCQ-TSS at Week 24', 'Recurrent HFH + CV Death', 'Core Lab LVESVi / NT-proBNP trajectory'],
            medianSampleSizeRange: 'Event-driven 200–450 primary events depending on enrichment (recent HFH + NT-proBNP stratification)',
            typicalTreatmentAndTotalDuration: '18–26 months median follow-up',
            standardControlArm: 'Placebo BID on stable background ARNI/ACEi/ARB + Beta-blocker + MRA + SGLT2i'
          },
          approvalPrecedent: [
            {
              programOrDrug: 'Dapagliflozin — DAPA-HF (AstraZeneca)',
              regulatoryOutcome: 'FDA & EMA Approved',
              primaryEndpointUsed: 'Composite of CV Death, HF Hospitalization, or Urgent HF Visit Requiring IV Therapy',
              durationAndSize: 'N = 4,744 · 18.2 months median',
              keyLesson: 'Including adjudicated urgent outpatient/ED IV diuretic HF visits captured clinically meaningful decompensation without hospitalization bias.'
            },
            {
              programOrDrug: 'Omecamtiv Mecarbil — GALACTIC-HF (Cytokinetics)',
              regulatoryOutcome: 'Positive Primary Endpoint (Greatest Benefit in LVEF <=28% Subgroup)',
              primaryEndpointUsed: 'Time to First HF Event or CV Death',
              durationAndSize: 'N = 8,256 · 21.8 months median',
              keyLesson: 'Stratifying by LVEF <=30% and automating blinded PK-guided titration prevented excessive plasma exposure and maximized contractility benefit.'
            }
          ],
          pressureCheck: [
            {
              severity: 'warning',
              dimension: 'AF NT-proBNP Enrichment Inflation',
              finding: 'Atrial fibrillation intrinsically elevates NT-proBNP 2–3x independent of LV filling pressure; using a flat 600 pg/mL cutoff over-enrolls lower-risk AF patients.',
              recommendation: 'Enforce rhythm-specific NT-proBNP thresholds (>=600 pg/mL sinus vs >=1200 pg/mL AF/flutter) and cap baseline AF at <=35% in IRT.'
            }
          ],
          precedentTrials: []
        },
        decisions: [
          {
            id: 'dec-crd-1',
            title: 'Cap Baseline Atrial Fibrillation Enrollment at <=35% in IRT',
            section: 'Section 5.1 Inclusion #2 & IRT Randomization',
            category: 'Endpoints & Stats',
            priority: 'high',
            ownerRole: 'VP Clinical Development',
            ownerName: 'Dr. Marcus Vance',
            ownerEmail: 'm.vance@vanguardcardio.com',
            dueDate: addDays(3),
            status: 'open',
            conflictSummary: 'European sites report ~45% AF prevalence in HFrEF clinics; Biostats notes AF patients require >=1200 pg/mL NT-proBNP and have higher non-HF arrhythmia noise.',
            sourceComments: ['Steering Committee Chair: "Cap AF at 35% + require NT-proBNP >=1200 pg/mL so true systolic pump failure drives events."'],
            optionA: 'Require NT-proBNP >=1200 pg/mL for AF/flutter at Screening AND cap AF stratum at 35% via IRT.',
            optionB: 'Require NT-proBNP >=1200 pg/mL without an IRT enrollment cap.',
            aiRecommendation: 'Adopt Option A — mirrors DAPA-HF/VICTORIA enrichment discipline and protects primary hazard ratio power.',
            recommendedChoice: 'optionA',
            ruling: null
          }
        ],
        eligibility: {
          inclusion: [
            '1. Adults >= 18 years with chronic NYHA Class II–IV Heart Failure and Central Echo Core Lab LVEF <= 40%.',
            '2. NT-proBNP >= 600 pg/mL in sinus rhythm (>= 400 pg/mL if HFH within 12 months) or >= 1200 pg/mL if atrial fibrillation/flutter.',
            '3. Stable background 4-pillar GDMT for >= 4 weeks prior to randomization.'
          ],
          exclusion: [
            '1. Acute decompensated HF requiring IV inotropes or mechanical support within 14 days.',
            '2. ACS, stroke, PCI, CABG, or CRT implantation within 90 days prior to Screening.',
            '3. eGFR < 25 mL/min/1.73m2 or symptomatic hypotension (SBP < 90 mmHg).'
          ]
        },
        soa: {
          visits: [
            { id: 'c_scr', label: 'Screening', window: 'Day -21 to -1', patientHours: 3.5, bloodMl: 28 },
            { id: 'c_d1', label: 'Day 1 (Rand)', window: 'Day 1', patientHours: 2.5, bloodMl: 22 },
            { id: 'c_w2', label: 'Week 2 PK/Echo', window: 'Day 14 (+/-2d)', patientHours: 2.5, bloodMl: 18 },
            { id: 'c_w6', label: 'Week 6 Titration', window: 'Day 42 (+/-3d)', patientHours: 2.5, bloodMl: 22 },
            { id: 'c_w24', label: 'Week 24 Remodel', window: 'Day 168 (+/-7d)', patientHours: 3.5, bloodMl: 28 }
          ],
          rows: [
            { proc: '2D/3D Transthoracic Echocardiogram (Core Lab)', category: 'Central Echo', cells: ['X', '', 'X', 'X', 'X'], footnote: 'a' },
            { proc: 'Central NT-proBNP, hs-Troponin T & Chemistry', category: 'Central Lab', cells: ['X', 'X', 'X', 'X', 'X'], footnote: '' },
            { proc: 'Blinded Trough VGC-405 PK Sample (IRT Titration)', category: 'PK / IRT', cells: ['', '', 'X', 'X', ''], footnote: 'b' },
            { proc: 'KCCQ-23 & EQ-5D-5L Patient ePRO', category: 'eCOA', cells: ['X', 'X', '', 'X', 'X'], footnote: '' }
          ],
          footnotes: {
            a: 'DICOM uploaded within 24h to Echo Core Lab; Screening LVEF <=40% required prior to IRT randomization.',
            b: 'Pre-dose morning trough draw feeds blinded IRT Week 6 wallet titration.'
          }
        },
        stressTest: {
          amendmentRiskScore: 19,
          riskRating: 'Low',
          executiveTakeaway: 'Well-harmonized HFrEF outcomes protocol; automated PK + Echo IRT titration and rhythm-stratified NT-proBNP cutoffs eliminate the top two historical HFrEF amendment triggers.',
          findings: []
        },
        qcChecks: {
          qcReadinessPct: 98,
          summary: 'All ICH M11 sections, SoA visit windows, and CEC adjudication triggers aligned.',
          checks: [
            {
              id: 'qc_crd_1',
              severity: 'pass',
              category: 'SoA vs. Protocol Body',
              locationA: 'Section 6.2 Blinded IRT Titration',
              locationB: 'SoA — Week 2 & Week 6 PK/Echo Rows',
              discrepancy: 'Trough PK & Core Lab Echo windows match 100% between Section 6.2 and SoA.',
              suggestedFix: 'Pass — ready for downstream execution.',
              resolved: true
            }
          ]
        }
      }
    ];
  }

  return { getSampleProtocols };
})();
