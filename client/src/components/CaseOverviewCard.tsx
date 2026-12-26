import {
  User,
  Fingerprint,
  MapPin,
  Briefcase,
  FileText,
  ShieldAlert
} from 'lucide-react';
import type { OnboardingCaseRecord } from '../types';
import { formatCurrency, humanizeLabel } from '../utils/format';

interface CaseOverviewCardProps {
  caseRecord: OnboardingCaseRecord;
}

function BoolText({ value, invertGood = false }: { value: boolean; invertGood?: boolean }) {
  const isGood = invertGood ? !value : value;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: isGood ? 'var(--emerald)' : 'var(--rose)', fontWeight: 600 }}>
      <span className={`status-dot ${isGood ? 'emerald' : 'rose'}`} aria-hidden="true" />
      {value ? 'Yes' : 'No'}
    </span>
  );
}

export function CaseOverviewCard({ caseRecord: c }: CaseOverviewCardProps) {
  const cp = c.customerProfile;
  const id = c.identityDetails;
  const addr = c.addressDetails;
  const emp = c.employmentFinancialInfo;
  const risk = c.basicRiskIndicators;

  return (
    <div className="sections-grid">
      <div className="card">
        <div className="card-header">
          <h4 className="card-title"><User size={15} color="var(--ink-secondary)" /> Customer profile</h4>
        </div>
        <div className="card-body kv-grid">
          <div className="kv-item"><span className="kv-label">Full name</span><span className="kv-val">{cp.fullName}</span></div>
          <div className="kv-item"><span className="kv-label">Date of birth</span><span className="kv-val mono">{cp.dateOfBirth}</span></div>
          <div className="kv-item"><span className="kv-label">Nationality</span><span className="kv-val mono">{cp.nationality}</span></div>
          <div className="kv-item"><span className="kv-label">Account type</span><span className="kv-val">{humanizeLabel(cp.accountType)}</span></div>
          <div className="kv-item"><span className="kv-label">Segment</span><span className="kv-val">{humanizeLabel(cp.customerSegment)}</span></div>
          <div className="kv-item"><span className="kv-label">Channel</span><span className="kv-val">{humanizeLabel(cp.onboardingChannel)}</span></div>
          <div className="kv-item"><span className="kv-label">Expected deposit / mo</span><span className="kv-val mono">{formatCurrency(cp.expectedMonthlyDepositUsd)}</span></div>
          <div className="kv-item"><span className="kv-label">International transfers</span><span className="kv-val"><BoolText value={cp.expectedInternationalTransfers} invertGood /></span></div>
          <div className="kv-item" style={{ gridColumn: '1 / -1' }}><span className="kv-label">Contact</span><span className="kv-val">{cp.email} · {cp.phone}</span></div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h4 className="card-title"><Fingerprint size={15} color="var(--ink-secondary)" /> Identity details</h4>
        </div>
        <div className="card-body kv-grid">
          <div className="kv-item"><span className="kv-label">Document type</span><span className="kv-val">{humanizeLabel(id.documentType)}</span></div>
          <div className="kv-item"><span className="kv-label">Document no.</span><span className="kv-val mono">{id.documentNumber}</span></div>
          <div className="kv-item"><span className="kv-label">Name on ID</span><span className="kv-val">{id.nameOnDocument}</span></div>
          <div className="kv-item"><span className="kv-label">DOB on ID</span><span className="kv-val mono">{id.dateOfBirthOnDocument}</span></div>
          <div className="kv-item"><span className="kv-label">Issuing country</span><span className="kv-val mono">{id.issuingCountry}</span></div>
          <div className="kv-item"><span className="kv-label">Expiry date</span><span className="kv-val mono">{id.expiryDate}</span></div>
          <div className="kv-item"><span className="kv-label">Biometric match</span><span className="kv-val mono">{id.biometricMatchScore}%</span></div>
          <div className="kv-item"><span className="kv-label">OCR confidence</span><span className="kv-val mono">{id.ocrConfidenceScore}%</span></div>
          <div className="kv-item"><span className="kv-label">Liveness passed</span><span className="kv-val"><BoolText value={id.livenessCheckPassed} /></span></div>
          <div className="kv-item"><span className="kv-label">Tampering signal</span><span className="kv-val"><BoolText value={id.tamperingSignalsDetected} invertGood /></span></div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h4 className="card-title"><MapPin size={15} color="var(--ink-secondary)" /> Address details</h4>
        </div>
        <div className="card-body kv-grid">
          <div className="kv-item" style={{ gridColumn: '1 / -1' }}><span className="kv-label">Address</span><span className="kv-val">{addr.residentialAddress}, {addr.city}, {addr.stateOrProvince} {addr.postalCode}, {addr.country}</span></div>
          <div className="kv-item"><span className="kv-label">Residency</span><span className="kv-val">{humanizeLabel(addr.residencyStatus)}</span></div>
          <div className="kv-item"><span className="kv-label">Months at address</span><span className="kv-val mono">{addr.monthsAtCurrentAddress}</span></div>
          <div className="kv-item"><span className="kv-label">Proof type</span><span className="kv-val">{humanizeLabel(addr.addressProofType)}</span></div>
          <div className="kv-item"><span className="kv-label">Proof issue date</span><span className="kv-val mono">{addr.addressProofIssueDate ?? 'Missing'}</span></div>
          <div className="kv-item"><span className="kv-label">Geo-IP match</span><span className="kv-val"><BoolText value={addr.addressMatchesGeoIp} /></span></div>
          <div className="kv-item"><span className="kv-label">Changes (12 mo)</span><span className="kv-val mono">{addr.recentAddressChangesLast12Months}</span></div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h4 className="card-title"><Briefcase size={15} color="var(--ink-secondary)" /> Employment & finances</h4>
        </div>
        <div className="card-body kv-grid">
          <div className="kv-item"><span className="kv-label">Employer</span><span className="kv-val">{emp.employerOrCompanyName}</span></div>
          <div className="kv-item"><span className="kv-label">Status</span><span className="kv-val">{humanizeLabel(emp.employmentStatus)}</span></div>
          <div className="kv-item"><span className="kv-label">Industry</span><span className="kv-val">{emp.industrySector}</span></div>
          <div className="kv-item"><span className="kv-label">Role & tenure</span><span className="kv-val">{emp.jobTitle} ({emp.tenureMonths} mo)</span></div>
          <div className="kv-item"><span className="kv-label">Declared income</span><span className="kv-val mono">{formatCurrency(emp.annualDeclaredIncomeUsd)}/yr</span></div>
          <div className="kv-item"><span className="kv-label">Verified income</span><span className="kv-val mono">{formatCurrency(emp.verifiedIncomeUsd)}</span></div>
          <div className="kv-item"><span className="kv-label">Source of funds</span><span className="kv-val">{humanizeLabel(emp.sourceOfFunds)}</span></div>
          <div className="kv-item"><span className="kv-label">Verification</span><span className="kv-val">{humanizeLabel(emp.employerVerificationStatus)}</span></div>
          <div className="kv-item"><span className="kv-label">Tax filing</span><span className="kv-val">{humanizeLabel(emp.taxFilingStatus)}</span></div>
          <div className="kv-item"><span className="kv-label">Income country</span><span className="kv-val mono">{emp.countryOfIncome}</span></div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h4 className="card-title"><FileText size={15} color="var(--ink-secondary)" /> Supporting documents ({c.supportingDocuments.length})</h4>
        </div>
        <div className="card-body">
          {c.supportingDocuments.length === 0 ? (
            <span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>No documents attached.</span>
          ) : (
            c.supportingDocuments.map((doc) => (
              <div key={doc.id} className="doc-row">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>{doc.fileName}</span>
                  <span
                    className={`badge ${
                      doc.verificationState === 'VERIFIED'
                        ? 'badge-emerald'
                        : doc.verificationState === 'FLAGGED' || doc.verificationState === 'MISSING'
                          ? 'badge-rose'
                          : 'badge-amber'
                    }`}
                  >
                    {humanizeLabel(doc.verificationState)}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                  {humanizeLabel(doc.category)} · Quality {doc.qualityScore}/100
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
                  {doc.extractedSummary}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h4 className="card-title"><ShieldAlert size={15} color="var(--ink-secondary)" /> Risk indicators</h4>
        </div>
        <div className="card-body kv-grid">
          <div className="kv-item"><span className="kv-label">Sanctions hit</span><span className="kv-val"><BoolText value={risk.sanctionsHit} invertGood /></span></div>
          <div className="kv-item"><span className="kv-label">PEP match</span><span className="kv-val"><BoolText value={risk.pepMatch} invertGood /></span></div>
          <div className="kv-item"><span className="kv-label">Adverse media</span><span className="kv-val"><BoolText value={risk.adverseMediaFlag} invertGood /></span></div>
          <div className="kv-item"><span className="kv-label">High-risk jurisdiction</span><span className="kv-val"><BoolText value={risk.highRiskJurisdiction} invertGood /></span></div>
          <div className="kv-item"><span className="kv-label">Prior closures</span><span className="kv-val"><BoolText value={risk.previousAccountClosures} invertGood /></span></div>
          <div className="kv-item"><span className="kv-label">Velocity / device alert</span><span className="kv-val"><BoolText value={risk.velocityAlertTriggered || risk.deviceMismatchFlag} invertGood /></span></div>
          {risk.sanctionsListMatched && (
            <div className="kv-item" style={{ gridColumn: '1 / -1' }}>
              <span className="kv-label">Sanctions list</span>
              <span className="kv-val mono" style={{ color: 'var(--rose)' }}>{risk.sanctionsListMatched}</span>
            </div>
          )}
          <div className="kv-item" style={{ gridColumn: '1 / -1' }}>
            <span className="kv-label">Notes</span>
            <span className="kv-val">{risk.declaredRiskNotes || 'None'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
