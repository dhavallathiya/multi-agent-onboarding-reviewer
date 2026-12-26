import type { OnboardingCaseInput } from '../../../shared/types.js';

/**
 * 100% synthetic/dummy onboarding cases covering 4 realistic banking scenarios:
 * 1. Clean Low-Risk  -> Expected: APPROVE (auto-approves under EXCEPTION_ONLY)
 * 2. High-Risk AML   -> Expected: REJECT (sanctions/PEP/tampering/offshore risk)
 * 3. Ambiguous Data  -> Expected: REFER_MANUAL_REVIEW (transliteration + income gap)
 * 4. Thin File / Gap -> Expected: REFER_MANUAL_REVIEW (missing secondary address proof + probation)
 */
export const SAMPLE_CASES: Array<OnboardingCaseInput & { id: string; caseReference: string; title: string }> = [
  {
    id: 'case-1001',
    caseReference: 'ONB-2026-1001',
    title: 'Aarav Mehta — Clean Salaried Retail Applicant',
    isSyntheticData: true,
    customerProfile: {
      fullName: 'Aarav Mehta',
      dateOfBirth: '1991-06-14',
      nationality: 'IN',
      email: 'aarav.mehta.demo@example.test',
      phone: '+91-98000-01001',
      accountType: 'PREMIUM_SAVINGS',
      customerSegment: 'MASS_AFFLUENT',
      onboardingChannel: 'MOBILE_APP',
      expectedMonthlyDepositUsd: 4200,
      expectedInternationalTransfers: false
    },
    identityDetails: {
      documentType: 'PASSPORT',
      documentNumber: 'SYN-IND-884210',
      issuingCountry: 'IN',
      issueDate: '2021-03-10',
      expiryDate: '2031-03-09',
      nameOnDocument: 'Aarav Mehta',
      dateOfBirthOnDocument: '1991-06-14',
      biometricMatchScore: 98,
      ocrConfidenceScore: 97,
      livenessCheckPassed: true,
      tamperingSignalsDetected: false
    },
    addressDetails: {
      residentialAddress: '402 Skyline Residency, Indiranagar',
      city: 'Bengaluru',
      stateOrProvince: 'Karnataka',
      postalCode: '560038',
      country: 'IN',
      residencyStatus: 'OWNER',
      monthsAtCurrentAddress: 42,
      addressProofType: 'UTILITY_BILL',
      addressProofIssueDate: '2026-11-18',
      addressMatchesGeoIp: true,
      recentAddressChangesLast12Months: 0
    },
    employmentFinancialInfo: {
      employmentStatus: 'FULL_TIME',
      employerOrCompanyName: 'Northstar Cloud Systems Pvt Ltd (Synthetic)',
      industrySector: 'Information Technology',
      jobTitle: 'Principal Software Engineer',
      tenureMonths: 54,
      annualDeclaredIncomeUsd: 78000,
      verifiedIncomeUsd: 76500,
      sourceOfFunds: 'SALARY',
      employerVerificationStatus: 'VERIFIED',
      taxFilingStatus: 'CURRENT',
      countryOfIncome: 'IN'
    },
    supportingDocuments: [
      {
        id: 'doc-1001-1',
        category: 'IDENTITY',
        fileName: 'synthetic_passport_aarav.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-20T09:15:00.000Z',
        verificationState: 'VERIFIED',
        extractedSummary: 'MRZ checksum valid. Name and DOB match customer profile 100%.',
        qualityScore: 98
      },
      {
        id: 'doc-1001-2',
        category: 'ADDRESS_PROOF',
        fileName: 'electricity_bill_nov2026.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-20T09:16:00.000Z',
        verificationState: 'VERIFIED',
        extractedSummary: 'BESCOM synthetic utility bill dated 2026-11-18 matching Indiranagar address.',
        qualityScore: 95
      },
      {
        id: 'doc-1001-3',
        category: 'INCOME_PROOF',
        fileName: 'salary_slips_q4_2026.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-20T09:18:00.000Z',
        verificationState: 'VERIFIED',
        extractedSummary: 'Three consecutive payslips confirming annualized salary of $76,500.',
        qualityScore: 96
      },
      {
        id: 'doc-1001-4',
        category: 'TAX_RECORD',
        fileName: 'tax_acknowledgement_fy25.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-20T09:19:00.000Z',
        verificationState: 'VERIFIED',
        extractedSummary: 'FY2025-26 return filed on time; employer matches payroll statement.',
        qualityScore: 94
      }
    ],
    basicRiskIndicators: {
      pepMatch: false,
      pepRelationship: 'NONE',
      sanctionsHit: false,
      sanctionsListMatched: null,
      adverseMediaFlag: false,
      highRiskJurisdiction: false,
      previousAccountClosures: false,
      velocityAlertTriggered: false,
      deviceMismatchFlag: false,
      declaredRiskNotes: 'Standard salaried digital onboarding. No screening hits.'
    }
  },
  {
    id: 'case-1002',
    caseReference: 'ONB-2026-1002',
    title: 'Vikramaditya Rao — Sanctions Hit & Tampered ID',
    isSyntheticData: true,
    customerProfile: {
      fullName: 'Vikramaditya Rao',
      dateOfBirth: '1978-11-02',
      nationality: 'ZZ',
      email: 'v.rao.holding.demo@example.test',
      phone: '+971-50-000-1002',
      accountType: 'BUSINESS_STARTER',
      customerSegment: 'SELF_EMPLOYED',
      onboardingChannel: 'WEB_PORTAL',
      expectedMonthlyDepositUsd: 85000,
      expectedInternationalTransfers: true
    },
    identityDetails: {
      documentType: 'PASSPORT',
      documentNumber: 'SYN-OFF-004912',
      issuingCountry: 'ZZ',
      issueDate: '2015-05-01',
      expiryDate: '2025-04-30',
      nameOnDocument: 'Vikram Rao',
      dateOfBirthOnDocument: '1979-11-02',
      biometricMatchScore: 54,
      ocrConfidenceScore: 63,
      livenessCheckPassed: false,
      tamperingSignalsDetected: true
    },
    addressDetails: {
      residentialAddress: 'Unit 19, Harbor Trade Tower (Virtual Office)',
      city: 'Freezone City',
      stateOrProvince: 'FZ',
      postalCode: '00000',
      country: 'ZZ',
      residencyStatus: 'TEMPORARY',
      monthsAtCurrentAddress: 1,
      addressProofType: 'NONE',
      addressProofIssueDate: null,
      addressMatchesGeoIp: false,
      recentAddressChangesLast12Months: 4
    },
    employmentFinancialInfo: {
      employmentStatus: 'SELF_EMPLOYED',
      employerOrCompanyName: 'Apex Global Commodities LLC (Shell Dummy)',
      industrySector: 'Unregulated Remittance & Cash Exchange',
      jobTitle: 'Managing Director',
      tenureMonths: 3,
      annualDeclaredIncomeUsd: 240000,
      verifiedIncomeUsd: 42000,
      sourceOfFunds: 'CASH_INTENSIVE',
      employerVerificationStatus: 'UNVERIFIABLE',
      taxFilingStatus: 'NOT_PROVIDED',
      countryOfIncome: 'ZZ'
    },
    supportingDocuments: [
      {
        id: 'doc-1002-1',
        category: 'IDENTITY',
        fileName: 'passport_scan_blurry.jpg',
        mimeType: 'image/jpeg',
        uploadedAt: '2026-12-21T14:02:00.000Z',
        verificationState: 'FLAGGED',
        extractedSummary: 'Document expired in April 2025. Digital font overlay anomaly detected near DOB.',
        qualityScore: 39
      },
      {
        id: 'doc-1002-2',
        category: 'BUSINESS_REG',
        fileName: 'freezone_trade_cert_draft.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-21T14:05:00.000Z',
        verificationState: 'FLAGGED',
        extractedSummary: 'Beneficial ownership registry incomplete; nominee director address flagged.',
        qualityScore: 44
      },
      {
        id: 'doc-1002-3',
        category: 'ADDRESS_PROOF',
        fileName: 'missing_address_proof.txt',
        mimeType: 'text/plain',
        uploadedAt: '2026-12-21T14:06:00.000Z',
        verificationState: 'MISSING',
        extractedSummary: 'Applicant did not upload a valid residential proof of address.',
        qualityScore: 0
      }
    ],
    basicRiskIndicators: {
      pepMatch: true,
      pepRelationship: 'DIRECT_PEP',
      sanctionsHit: true,
      sanctionsListMatched: 'SYNTHETIC-OFAC-CONSOLIDATED-TEST-LIST',
      adverseMediaFlag: true,
      highRiskJurisdiction: true,
      previousAccountClosures: true,
      velocityAlertTriggered: true,
      deviceMismatchFlag: true,
      declaredRiskNotes: 'Multiple synthetic AML alerts triggered: sanctions list match, prior closure, cash-intensive cross-border flows.'
    }
  },
  {
    id: 'case-1003',
    caseReference: 'ONB-2026-1003',
    title: 'Priya Nair — Name Mismatch & Freelance Income Variance',
    isSyntheticData: true,
    customerProfile: {
      fullName: 'Priya Nair',
      dateOfBirth: '1988-09-23',
      nationality: 'IN',
      email: 'priya.nair.design.demo@example.test',
      phone: '+91-98000-01003',
      accountType: 'PERSONAL_CHECKING',
      customerSegment: 'SELF_EMPLOYED',
      onboardingChannel: 'WEB_PORTAL',
      expectedMonthlyDepositUsd: 11500,
      expectedInternationalTransfers: true
    },
    identityDetails: {
      documentType: 'NATIONAL_ID',
      documentNumber: 'SYN-NID-552109',
      issuingCountry: 'IN',
      issueDate: '2020-07-15',
      expiryDate: '2030-07-14',
      nameOnDocument: 'Priya Kumari Nair',
      dateOfBirthOnDocument: '1988-09-23',
      biometricMatchScore: 86,
      ocrConfidenceScore: 84,
      livenessCheckPassed: true,
      tamperingSignalsDetected: false
    },
    addressDetails: {
      residentialAddress: '18 Lakeview Terraces, Bandra West',
      city: 'Mumbai',
      stateOrProvince: 'Maharashtra',
      postalCode: '400050',
      country: 'IN',
      residencyStatus: 'TENANT',
      monthsAtCurrentAddress: 6,
      addressProofType: 'LEASE_AGREEMENT',
      addressProofIssueDate: '2026-06-05',
      addressMatchesGeoIp: true,
      recentAddressChangesLast12Months: 2
    },
    employmentFinancialInfo: {
      employmentStatus: 'SELF_EMPLOYED',
      employerOrCompanyName: 'Studio Priya Design Collective (Synthetic)',
      industrySector: 'Product Design Consulting',
      jobTitle: 'Independent Principal Designer',
      tenureMonths: 18,
      annualDeclaredIncomeUsd: 135000,
      verifiedIncomeUsd: 88000,
      sourceOfFunds: 'BUSINESS_REVENUE',
      employerVerificationStatus: 'PENDING',
      taxFilingStatus: 'DELAYED',
      countryOfIncome: 'US'
    },
    supportingDocuments: [
      {
        id: 'doc-1003-1',
        category: 'IDENTITY',
        fileName: 'national_id_priya_kumari_nair.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-22T10:11:00.000Z',
        verificationState: 'VERIFIED',
        extractedSummary: 'Valid ID. Middle name "Kumari" appears on document but omitted in application profile.',
        qualityScore: 88
      },
      {
        id: 'doc-1003-2',
        category: 'ADDRESS_PROOF',
        fileName: 'lease_agreement_bandra_2026.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-22T10:14:00.000Z',
        verificationState: 'PENDING_REVIEW',
        extractedSummary: 'Notarized rental lease older than 3 months; secondary utility bill not yet attached.',
        qualityScore: 76
      },
      {
        id: 'doc-1003-3',
        category: 'INCOME_PROOF',
        fileName: 'client_invoices_2026.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-22T10:17:00.000Z',
        verificationState: 'PENDING_REVIEW',
        extractedSummary: 'Self-issued invoices total $135k; linked tax summary reflects only $88k prior year income.',
        qualityScore: 72
      }
    ],
    basicRiskIndicators: {
      pepMatch: true,
      pepRelationship: 'CLOSE_ASSOCIATE',
      sanctionsHit: false,
      sanctionsListMatched: null,
      adverseMediaFlag: false,
      highRiskJurisdiction: false,
      previousAccountClosures: false,
      velocityAlertTriggered: false,
      deviceMismatchFlag: false,
      declaredRiskNotes: 'Possible indirect PEP associate hit via spouse public board role. Requires manual EDD verification.'
    }
  },
  {
    id: 'case-1004',
    caseReference: 'ONB-2026-1004',
    title: 'Daniel Okafor — Newly Relocated Expat (Thin File)',
    isSyntheticData: true,
    customerProfile: {
      fullName: 'Daniel Okafor',
      dateOfBirth: '1994-02-19',
      nationality: 'GB',
      email: 'daniel.okafor.demo@example.test',
      phone: '+44-7700-900104',
      accountType: 'PERSONAL_CHECKING',
      customerSegment: 'EXPAT',
      onboardingChannel: 'BRANCH_ASSISTED',
      expectedMonthlyDepositUsd: 6800,
      expectedInternationalTransfers: true
    },
    identityDetails: {
      documentType: 'PASSPORT',
      documentNumber: 'SYN-GBR-339104',
      issuingCountry: 'GB',
      issueDate: '2023-08-01',
      expiryDate: '2033-07-31',
      nameOnDocument: 'Daniel Okafor',
      dateOfBirthOnDocument: '1994-02-19',
      biometricMatchScore: 95,
      ocrConfidenceScore: 94,
      livenessCheckPassed: true,
      tamperingSignalsDetected: false
    },
    addressDetails: {
      residentialAddress: '12B Marina Heights, Corporate Serviced Apt',
      city: 'Singapore',
      stateOrProvince: 'Central',
      postalCode: '018989',
      country: 'SG',
      residencyStatus: 'COMPANY_PROVIDED',
      monthsAtCurrentAddress: 1,
      addressProofType: 'NONE',
      addressProofIssueDate: null,
      addressMatchesGeoIp: true,
      recentAddressChangesLast12Months: 1
    },
    employmentFinancialInfo: {
      employmentStatus: 'FULL_TIME',
      employerOrCompanyName: 'Helios Robotics APAC Pte Ltd (Synthetic)',
      industrySector: 'Robotics & Automation',
      jobTitle: 'Embedded Systems Engineer',
      tenureMonths: 2,
      annualDeclaredIncomeUsd: 92000,
      verifiedIncomeUsd: null,
      sourceOfFunds: 'SALARY',
      employerVerificationStatus: 'PENDING',
      taxFilingStatus: 'CURRENT',
      countryOfIncome: 'SG'
    },
    supportingDocuments: [
      {
        id: 'doc-1004-1',
        category: 'IDENTITY',
        fileName: 'uk_passport_daniel_okafor.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-23T06:30:00.000Z',
        verificationState: 'VERIFIED',
        extractedSummary: 'Valid UK biometric passport verified in branch.',
        qualityScore: 96
      },
      {
        id: 'doc-1004-2',
        category: 'INCOME_PROOF',
        fileName: 'offer_letter_helios_apac.pdf',
        mimeType: 'application/pdf',
        uploadedAt: '2026-12-23T06:32:00.000Z',
        verificationState: 'PENDING_REVIEW',
        extractedSummary: 'Signed employment offer letter showing $92k/yr base; first payroll slip not yet generated.',
        qualityScore: 89
      }
    ],
    basicRiskIndicators: {
      pepMatch: false,
      pepRelationship: 'NONE',
      sanctionsHit: false,
      sanctionsListMatched: null,
      adverseMediaFlag: false,
      highRiskJurisdiction: false,
      previousAccountClosures: false,
      velocityAlertTriggered: false,
      deviceMismatchFlag: false,
      declaredRiskNotes: 'Clean applicant background, but relocated 3 weeks ago with missing proof of permanent address and first payslip.'
    }
  }
];
