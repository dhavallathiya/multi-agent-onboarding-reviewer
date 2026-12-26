import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { OnboardingCaseInput } from '../types';

interface CreateCaseModalProps {
  onClose: () => void;
  onCreate: (input: OnboardingCaseInput) => Promise<void>;
}

const DEFAULT_FORM = {
  fullName: 'Rohan Kulkarni',
  dateOfBirth: '1993-04-12',
  nationality: 'IN',
  email: 'rohan.kulkarni.demo@example.test',
  phone: '+91-98000-02001',
  accountType: 'PERSONAL_CHECKING' as OnboardingCaseInput['customerProfile']['accountType'],
  customerSegment: 'RETAIL' as OnboardingCaseInput['customerProfile']['customerSegment'],
  onboardingChannel: 'MOBILE_APP' as OnboardingCaseInput['customerProfile']['onboardingChannel'],
  expectedMonthlyDepositUsd: 3500,
  expectedInternationalTransfers: false,

  documentType: 'PASSPORT' as OnboardingCaseInput['identityDetails']['documentType'],
  documentNumber: 'SYN-IND-991122',
  issuingCountry: 'IN',
  issueDate: '2022-01-10',
  expiryDate: '2032-01-09',
  nameOnDocument: 'Rohan Kulkarni',
  dateOfBirthOnDocument: '1993-04-12',
  biometricMatchScore: 96,
  ocrConfidenceScore: 95,
  livenessCheckPassed: true,
  tamperingSignalsDetected: false,

  residentialAddress: '74 Green Park Avenue',
  city: 'Pune',
  stateOrProvince: 'Maharashtra',
  postalCode: '411004',
  country: 'IN',
  residencyStatus: 'TENANT' as OnboardingCaseInput['addressDetails']['residencyStatus'],
  monthsAtCurrentAddress: 24,
  addressProofType: 'UTILITY_BILL' as OnboardingCaseInput['addressDetails']['addressProofType'],
  addressProofIssueDate: '2026-11-28',
  addressMatchesGeoIp: true,
  recentAddressChangesLast12Months: 0,

  employmentStatus: 'FULL_TIME' as OnboardingCaseInput['employmentFinancialInfo']['employmentStatus'],
  employerOrCompanyName: 'Cobalt FinTech Labs (Synthetic)',
  industrySector: 'Software Engineering',
  jobTitle: 'Senior Backend Engineer',
  tenureMonths: 36,
  annualDeclaredIncomeUsd: 62000,
  verifiedIncomeUsd: 61500,
  sourceOfFunds: 'SALARY' as OnboardingCaseInput['employmentFinancialInfo']['sourceOfFunds'],
  employerVerificationStatus: 'VERIFIED' as OnboardingCaseInput['employmentFinancialInfo']['employerVerificationStatus'],
  taxFilingStatus: 'CURRENT' as OnboardingCaseInput['employmentFinancialInfo']['taxFilingStatus'],
  countryOfIncome: 'IN',

  pepMatch: false,
  pepRelationship: 'NONE' as OnboardingCaseInput['basicRiskIndicators']['pepRelationship'],
  sanctionsHit: false,
  adverseMediaFlag: false,
  highRiskJurisdiction: false,
  previousAccountClosures: false,
  velocityAlertTriggered: false,
  deviceMismatchFlag: false,
  declaredRiskNotes: 'Synthetic case created via dashboard form.'
};

export function CreateCaseModal({ onClose, onCreate }: CreateCaseModalProps) {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (preset: 'CLEAN' | 'HIGH_RISK' | 'AMBIGUOUS') => {
    if (preset === 'CLEAN') {
      setForm(DEFAULT_FORM);
    } else if (preset === 'HIGH_RISK') {
      setForm({
        ...DEFAULT_FORM,
        fullName: 'Karan Devraj',
        nameOnDocument: 'K. Devraj',
        expiryDate: '2024-06-01',
        biometricMatchScore: 58,
        livenessCheckPassed: false,
        tamperingSignalsDetected: true,
        addressProofType: 'NONE',
        addressMatchesGeoIp: false,
        employerVerificationStatus: 'UNVERIFIABLE',
        sourceOfFunds: 'CASH_INTENSIVE',
        annualDeclaredIncomeUsd: 220000,
        verifiedIncomeUsd: 35000,
        expectedMonthlyDepositUsd: 55000,
        taxFilingStatus: 'NOT_PROVIDED',
        pepMatch: true,
        pepRelationship: 'DIRECT_PEP',
        sanctionsHit: true,
        highRiskJurisdiction: true,
        adverseMediaFlag: true,
        declaredRiskNotes: 'High-risk synthetic preset with sanctions hit & tampered ID.'
      });
    } else {
      setForm({
        ...DEFAULT_FORM,
        fullName: 'Meera Krishnan',
        nameOnDocument: 'Meera S. Krishnan',
        biometricMatchScore: 84,
        monthsAtCurrentAddress: 4,
        addressProofIssueDate: '2026-06-15',
        employmentStatus: 'SELF_EMPLOYED',
        employerVerificationStatus: 'PENDING',
        annualDeclaredIncomeUsd: 118000,
        verifiedIncomeUsd: 79000,
        taxFilingStatus: 'DELAYED',
        pepMatch: true,
        pepRelationship: 'FAMILY_MEMBER',
        declaredRiskNotes: 'Ambiguous synthetic preset with middle name variance, income gap, and indirect PEP.'
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      const payload: OnboardingCaseInput = {
        isSyntheticData: true,
        title: `${form.fullName} — Synthetic ${form.accountType.replace(/_/g, ' ')}`,
        customerProfile: {
          fullName: form.fullName,
          dateOfBirth: form.dateOfBirth,
          nationality: form.nationality,
          email: form.email,
          phone: form.phone,
          accountType: form.accountType,
          customerSegment: form.customerSegment,
          onboardingChannel: form.onboardingChannel,
          expectedMonthlyDepositUsd: Number(form.expectedMonthlyDepositUsd),
          expectedInternationalTransfers: form.expectedInternationalTransfers
        },
        identityDetails: {
          documentType: form.documentType,
          documentNumber: form.documentNumber,
          issuingCountry: form.issuingCountry,
          issueDate: form.issueDate,
          expiryDate: form.expiryDate,
          nameOnDocument: form.nameOnDocument,
          dateOfBirthOnDocument: form.dateOfBirthOnDocument,
          biometricMatchScore: Number(form.biometricMatchScore),
          ocrConfidenceScore: Number(form.ocrConfidenceScore),
          livenessCheckPassed: form.livenessCheckPassed,
          tamperingSignalsDetected: form.tamperingSignalsDetected
        },
        addressDetails: {
          residentialAddress: form.residentialAddress,
          city: form.city,
          stateOrProvince: form.stateOrProvince,
          postalCode: form.postalCode,
          country: form.country,
          residencyStatus: form.residencyStatus,
          monthsAtCurrentAddress: Number(form.monthsAtCurrentAddress),
          addressProofType: form.addressProofType,
          addressProofIssueDate: form.addressProofType === 'NONE' ? null : form.addressProofIssueDate || null,
          addressMatchesGeoIp: form.addressMatchesGeoIp,
          recentAddressChangesLast12Months: Number(form.recentAddressChangesLast12Months)
        },
        employmentFinancialInfo: {
          employmentStatus: form.employmentStatus,
          employerOrCompanyName: form.employerOrCompanyName,
          industrySector: form.industrySector,
          jobTitle: form.jobTitle,
          tenureMonths: Number(form.tenureMonths),
          annualDeclaredIncomeUsd: Number(form.annualDeclaredIncomeUsd),
          verifiedIncomeUsd: Number.isFinite(form.verifiedIncomeUsd) ? Number(form.verifiedIncomeUsd) : null,
          sourceOfFunds: form.sourceOfFunds,
          employerVerificationStatus: form.employerVerificationStatus,
          taxFilingStatus: form.taxFilingStatus,
          countryOfIncome: form.countryOfIncome
        },
        supportingDocuments: [
          {
            id: `doc-id-${Date.now()}`,
            category: 'IDENTITY',
            fileName: `${form.documentType.toLowerCase()}_${form.fullName.toLowerCase().replace(/\s+/g, '_')}.pdf`,
            mimeType: 'application/pdf',
            uploadedAt: new Date().toISOString(),
            verificationState: form.tamperingSignalsDetected ? 'FLAGGED' : 'VERIFIED',
            extractedSummary: form.tamperingSignalsDetected
              ? 'Synthetic document tampering signal detected.'
              : 'Synthetic identity document uploaded and OCR extracted.',
            qualityScore: form.ocrConfidenceScore
          },
          ...(form.addressProofType !== 'NONE'
            ? [
                {
                  id: `doc-addr-${Date.now()}`,
                  category: 'ADDRESS_PROOF' as const,
                  fileName: `${form.addressProofType.toLowerCase()}.pdf`,
                  mimeType: 'application/pdf',
                  uploadedAt: new Date().toISOString(),
                  verificationState: 'VERIFIED' as const,
                  extractedSummary: `Synthetic ${form.addressProofType.replace(/_/g, ' ')} dated ${form.addressProofIssueDate}.`,
                  qualityScore: 91
                }
              ]
            : [])
        ],
        basicRiskIndicators: {
          pepMatch: form.pepMatch,
          pepRelationship: form.pepMatch ? form.pepRelationship : 'NONE',
          sanctionsHit: form.sanctionsHit,
          sanctionsListMatched: form.sanctionsHit ? 'SYNTHETIC-TEST-SANCTIONS-LIST' : null,
          adverseMediaFlag: form.adverseMediaFlag,
          highRiskJurisdiction: form.highRiskJurisdiction,
          previousAccountClosures: form.previousAccountClosures,
          velocityAlertTriggered: form.velocityAlertTriggered,
          deviceMismatchFlag: form.deviceMismatchFlag,
          declaredRiskNotes: form.declaredRiskNotes
        }
      };
      await onCreate(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create case.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Create Synthetic Onboarding Case</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          <div className="modal-body">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>Quick Presets:</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyPreset('CLEAN')}>
                Clean Approve
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyPreset('AMBIGUOUS')}>
                Ambiguous Review
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyPreset('HIGH_RISK')}>
                High-Risk Reject
              </button>
            </div>

            {error && <div className="alert-error">{error}</div>}

            <h4 style={{ margin: '4px 0 0', fontSize: 13 }}>1. Customer & Identity</h4>
            <div className="form-grid">
              <div className="field">
                <label>Full Name</label>
                <input
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Name on ID Document</label>
                <input
                  value={form.nameOnDocument}
                  onChange={(e) => setForm({ ...form, nameOnDocument: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>ID Expiry Date (YYYY-MM-DD)</label>
                <input
                  value={form.expiryDate}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Biometric Match (0–100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.biometricMatchScore}
                  onChange={(e) => setForm({ ...form, biometricMatchScore: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Expected Monthly Deposit (USD)</label>
                <input
                  type="number"
                  min={0}
                  value={form.expectedMonthlyDepositUsd}
                  onChange={(e) => setForm({ ...form, expectedMonthlyDepositUsd: Number(e.target.value) })}
                />
              </div>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.livenessCheckPassed}
                  onChange={(e) => setForm({ ...form, livenessCheckPassed: e.target.checked })}
                />
                Liveness check passed
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.tamperingSignalsDetected}
                  onChange={(e) => setForm({ ...form, tamperingSignalsDetected: e.target.checked })}
                />
                Document tampering detected
              </label>
            </div>

            <h4 style={{ margin: '6px 0 0', fontSize: 13 }}>2. Address & Employment</h4>
            <div className="form-grid">
              <div className="field">
                <label>Address Proof Type</label>
                <select
                  value={form.addressProofType}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      addressProofType: e.target.value as OnboardingCaseInput['addressDetails']['addressProofType']
                    })
                  }
                >
                  <option value="UTILITY_BILL">Utility Bill</option>
                  <option value="BANK_STATEMENT">Bank Statement</option>
                  <option value="LEASE_AGREEMENT">Lease Agreement</option>
                  <option value="NONE">None (Missing)</option>
                </select>
              </div>
              <div className="field">
                <label>Employer Verification</label>
                <select
                  value={form.employerVerificationStatus}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      employerVerificationStatus: e.target.value as OnboardingCaseInput['employmentFinancialInfo']['employerVerificationStatus']
                    })
                  }
                >
                  <option value="VERIFIED">Verified</option>
                  <option value="PENDING">Pending</option>
                  <option value="UNVERIFIABLE">Unverifiable</option>
                  <option value="MISMATCH">Mismatch</option>
                </select>
              </div>
              <div className="field">
                <label>Annual Declared Income (USD)</label>
                <input
                  type="number"
                  min={0}
                  value={form.annualDeclaredIncomeUsd}
                  onChange={(e) => setForm({ ...form, annualDeclaredIncomeUsd: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Verified Income (USD)</label>
                <input
                  type="number"
                  min={0}
                  value={form.verifiedIncomeUsd}
                  onChange={(e) => setForm({ ...form, verifiedIncomeUsd: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Source of Funds</label>
                <select
                  value={form.sourceOfFunds}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      sourceOfFunds: e.target.value as OnboardingCaseInput['employmentFinancialInfo']['sourceOfFunds']
                    })
                  }
                >
                  <option value="SALARY">Salary</option>
                  <option value="BUSINESS_REVENUE">Business Revenue</option>
                  <option value="SAVINGS">Savings</option>
                  <option value="INVESTMENTS">Investments</option>
                  <option value="CASH_INTENSIVE">Cash Intensive (High Risk)</option>
                </select>
              </div>
              <div className="field">
                <label>Tax Filing Status</label>
                <select
                  value={form.taxFilingStatus}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      taxFilingStatus: e.target.value as OnboardingCaseInput['employmentFinancialInfo']['taxFilingStatus']
                    })
                  }
                >
                  <option value="CURRENT">Current</option>
                  <option value="DELAYED">Delayed</option>
                  <option value="NOT_PROVIDED">Not Provided</option>
                </select>
              </div>
            </div>

            <h4 style={{ margin: '6px 0 0', fontSize: 13 }}>3. Risk Screening Indicators</h4>
            <div className="form-grid">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.sanctionsHit}
                  onChange={(e) => setForm({ ...form, sanctionsHit: e.target.checked })}
                />
                Sanctions Hit
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.pepMatch}
                  onChange={(e) => setForm({ ...form, pepMatch: e.target.checked })}
                />
                PEP Match
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.highRiskJurisdiction}
                  onChange={(e) => setForm({ ...form, highRiskJurisdiction: e.target.checked })}
                />
                High-Risk Jurisdiction
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.adverseMediaFlag}
                  onChange={(e) => setForm({ ...form, adverseMediaFlag: e.target.checked })}
                />
                Adverse Media Flag
              </label>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSaving}>
              {isSaving ? 'Creating...' : 'Create Synthetic Case'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
