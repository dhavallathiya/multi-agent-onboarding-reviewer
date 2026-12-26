import { useRef, useState } from 'react';
import { Upload, X, Download } from 'lucide-react';

interface UploadJsonModalProps {
  onClose: () => void;
  onUpload: (jsonText: string) => Promise<void>;
}

const SAMPLE_TEMPLATE = {
  title: 'Elena Petrova — Uploaded Synthetic JSON Case',
  isSyntheticData: true,
  customerProfile: {
    fullName: 'Elena Petrova',
    dateOfBirth: '1990-08-21',
    nationality: 'DE',
    email: 'elena.petrova.demo@example.test',
    phone: '+49-151-0000-1009',
    accountType: 'PERSONAL_CHECKING',
    customerSegment: 'RETAIL',
    onboardingChannel: 'WEB_PORTAL',
    expectedMonthlyDepositUsd: 3800,
    expectedInternationalTransfers: false
  },
  identityDetails: {
    documentType: 'PASSPORT',
    documentNumber: 'SYN-DEU-442910',
    issuingCountry: 'DE',
    issueDate: '2022-04-01',
    expiryDate: '2032-03-31',
    nameOnDocument: 'Elena Petrova',
    dateOfBirthOnDocument: '1990-08-21',
    biometricMatchScore: 95,
    ocrConfidenceScore: 94,
    livenessCheckPassed: true,
    tamperingSignalsDetected: false
  },
  addressDetails: {
    residentialAddress: '29 Lindenstrasse',
    city: 'Berlin',
    stateOrProvince: 'Berlin',
    postalCode: '10969',
    country: 'DE',
    residencyStatus: 'TENANT',
    monthsAtCurrentAddress: 20,
    addressProofType: 'UTILITY_BILL',
    addressProofIssueDate: '2026-11-22',
    addressMatchesGeoIp: true,
    recentAddressChangesLast12Months: 0
  },
  employmentFinancialInfo: {
    employmentStatus: 'FULL_TIME',
    employerOrCompanyName: 'Nordic BioAnalytics GmbH (Synthetic)',
    industrySector: 'Biotechnology',
    jobTitle: 'Data Scientist',
    tenureMonths: 30,
    annualDeclaredIncomeUsd: 74000,
    verifiedIncomeUsd: 73200,
    sourceOfFunds: 'SALARY',
    employerVerificationStatus: 'VERIFIED',
    taxFilingStatus: 'CURRENT',
    countryOfIncome: 'DE'
  },
  supportingDocuments: [
    {
      id: 'doc-upload-1',
      category: 'IDENTITY',
      fileName: 'passport_elena_petrova.pdf',
      mimeType: 'application/pdf',
      uploadedAt: '2026-12-25T10:00:00.000Z',
      verificationState: 'VERIFIED',
      extractedSummary: 'Valid biometric passport matching applicant details.',
      qualityScore: 95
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
    declaredRiskNotes: 'Uploaded synthetic clean case JSON.'
  }
};

export function UploadJsonModal({ onClose, onUpload }: UploadJsonModalProps) {
  const [jsonText, setJsonText] = useState(JSON.stringify(SAMPLE_TEMPLATE, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    const text = await file.text();
    setJsonText(text);
    setError(null);
  };

  const downloadSample = () => {
    const blob = new Blob([JSON.stringify(SAMPLE_TEMPLATE, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample-synthetic-onboarding-case.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async () => {
    setError(null);
    setIsUploading(true);
    try {
      await onUpload(jsonText);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON upload.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Upload Synthetic Case JSON</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Drop a JSON file or paste a synthetic onboarding payload validated by Zod schema.
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={downloadSample}>
              <Download size={13} />
              Download Sample JSON
            </button>
          </div>

          <div
            className="dropzone"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files[0];
              if (file) void handleFile(file);
            }}
          >
            <Upload size={20} color="#1d4ed8" />
            <div style={{ fontWeight: 600, marginTop: 4 }}>Click to choose a `.json` file or drag & drop here</div>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
          </div>

          {error && <div className="alert-error">{error}</div>}

          <div className="field">
            <label>JSON Payload</label>
            <textarea
              className="mono"
              rows={13}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              style={{ fontSize: 11.5 }}
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={isUploading} onClick={handleSubmit}>
            {isUploading ? 'Validating & Saving...' : 'Upload Case'}
          </button>
        </div>
      </div>
    </div>
  );
}
