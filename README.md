# NOVA BILL MAKER

Commercial business invoicing application designed with **NOVA AURA UI — Aura Fusion** (`#FFFFFF`, Electric Blue `#2563EB`, Light Blue `#60A5FA`, Deep Navy `#0B1B34`).

This repository contains:
1. **Live Interactive Workspace (Root Vite + React + TypeScript)**: Fully functional web and mobile-portrait invoicing application powered by **Firebase Authentication**, **Cloud Firestore** (offline-first local cache), **jsPDF** PDF generation/sharing/printing, **Recharts** reports, and hardened `firestore.rules`.
2. **Native Android Project (`android/`)**: Clean Kotlin + Jetpack Compose + Material 3 + MVVM architecture mirroring the same Firestore schema, invoice calculation rules, PDF generation (`android.graphics.pdf.PdfDocument`), and modular billing interface.

> Note: This hosted workspace previews and builds the web runtime (`npm run build`). To compile the native Android APK, open the `android/` directory in Android Studio with your `google-services.json`.

---

## Core Features Implemented
- **Authentication & Business Profile**: Google Sign-In via Firebase Authentication, isolated per-user workspace setup, compressed logo upload, tax/currency/numbering defaults.
- **Dashboard**: Total invoices, total sales, pending payments, monthly revenue chart, recent invoices, and quick actions.
- **Invoice Maker**: Automatic sequential invoice numbers, saved or custom customers, catalog item insertion, live line items, percentage/fixed discounts, configurable taxes, due dates (Net 7/14/30/60), notes, terms, and side-by-side preview.
- **PDF Generator**: 3 templates (*Modern*, *Classic*, *Minimal*), real client-side A4 PDF generation (`jsPDF`), preview modal, download, print, and Web Share API sharing.
- **Customer & Product Management**: Search, add, edit, delete, and customer invoice history lookup.
- **Reports**: Annual sales bar chart, invoice status pie breakdown, pending payment aging table, and CSV export.
- **Settings & Modular Billing**: Business profile editor, currency, invoice numbering, tax defaults, light/dark theme toggle, JSON backup export, and a disabled-by-default subscription architecture (payment processing stays off until a verified provider such as Google Play Billing or Stripe is connected; existing invoices always remain accessible).

---

## Data & Security Architecture
- All user data is isolated strictly under `/users/{userId}/`:
  - `/users/{userId}/profile/business`
  - `/users/{userId}/customers/{customerId}`
  - `/users/{userId}/products/{productId}`
  - `/users/{userId}/invoices/{invoiceId}`
  - `/users/{userId}/invoices/{invoiceId}/items/{itemId}`
- Security rules (`firestore.rules`) enforce verified ownership, immutable `ownerId`/`createdAt`, strict allowed keys (`hasOnly`), server-timestamp integrity (`request.time`), arithmetic validation on invoice totals and line items, and terminal-state locking on `cancelled` invoices.
- Rules passed `@firebase/eslint-plugin-security-rules` checks. **Review and customize `firestore.rules` before broad production rollout.**

---

## Project Structure
```text
.
├── firebase-blueprint.json          # Schema IR synced with Firestore rules
├── firestore.rules                  # Hardened Zero-Trust Firestore security rules
├── security_spec.md                 # Data invariants & Dirty Dozen attack tests
├── eslint.config.mjs                # Security rules ESLint configuration
├── index.html                       # Metadata & NOVA AURA fonts
├── src/
│   ├── App.tsx                      # Auth gate, shell, sidebar & mobile bottom nav
│   ├── index.css                    # Tailwind v4 tokens, dark mode & print styles
│   ├── types/models.ts              # Strict TypeScript models & currency formatter
│   ├── lib/
│   │   ├── firebase.ts              # Firebase init, persistent offline cache, errors
│   │   ├── firestoreRepo.ts         # Atomic CRUD repository & batch invoice writes
│   │   ├── invoiceMath.ts           # Pure Zod-validated calculations & CSV export
│   │   └── pdfGenerator.ts          # Commercial jsPDF builder & Web Share API
│   └── components/
│       ├── AuthScreen.tsx
│       ├── BusinessSetupScreen.tsx
│       ├── DashboardView.tsx
│       ├── InvoiceMakerView.tsx
│       ├── InvoiceHistoryView.tsx
│       ├── InvoicePreviewSheet.tsx
│       ├── PdfPreviewModal.tsx
│       ├── CustomersView.tsx
│       ├── ProductsView.tsx
│       ├── ReportsView.tsx
│       ├── SettingsView.tsx
│       ├── ErrorBoundary.tsx
│       └── ui/NovaPrimitives.tsx
└── android/                         # Native Android Kotlin & Jetpack Compose project
    ├── build.gradle.kts
    ├── settings.gradle.kts
    └── app/
        ├── build.gradle.kts
        └── src/main/
            ├── AndroidManifest.xml
            ├── res/xml/file_paths.xml
            └── java/com/novabill/app/
                ├── MainActivity.kt
                ├── ui/theme/NovaTheme.kt
                ├── data/model/Models.kt
                ├── domain/InvoiceCalculator.kt
                ├── data/repository/FirestoreInvoiceRepository.kt
                ├── pdf/InvoicePdfGenerator.kt
                └── billing/SubscriptionManager.kt
```

---

## Running Locally
### Live Web Workspace
```bash
npm install
npm run lint
npm run build
```

### Native Android App (`android/`)
1. Open `/android` in Android Studio Ladybug or newer.
2. Add your Firebase `google-services.json` into `android/app/`.
3. Enable Google Sign-In in Firebase Console and register your app SHA-1/SHA-256 fingerprint.
4. Sync Gradle and run on an Android 8.0+ (API 26+) device or emulator.
