# Company Project Hub

## Product Requirements Document (PRD), Technical Requirements and Implementation Roadmap

**Document version:** 1.0\
**Status:** Initial product specification\
**Product:** Company Project Hub (CPH)\
**Product type:** Internal project and technical operations management
portal\
**Primary user:** Company owner / administrator\
**Deployment model:** Self-hosted / local server\
**Initial platform:** Responsive web application\
**Initial release scope:** Single-user MVP

------------------------------------------------------------------------

# 1. Executive Summary

Company Project Hub is a centralized, self-hosted web application for
managing the complete lifecycle of a software development company's
projects.

The system will provide one place to maintain:

-   Project profiles and business details.
-   README files and technical documentation.
-   Technology stacks and architecture information.
-   Development phases, roadmaps and progress.
-   Tasks, deadlines, dependencies and milestones.
-   Build, deployment and rollback guides.
-   Hosting accounts, servers, domains, DNS and SSL details.
-   Secure references to passwords, API keys and other credentials.
-   Android and iOS application publishing information.
-   Google Play Console and App Store release records.
-   LLM, developer-tool and software subscriptions.
-   Operational expenses, renewals and invoices.
-   Project activity, reports and backups.

The application is intended to become the company's single source of
truth for project and operational information.

## 1.1 Product goals

1.  Maintain complete and consistent information for every project.
2.  Understand project status, health, development progress and delivery
    dates quickly.
3.  Keep technical documentation and deployment instructions easy to
    find.
4.  Track hosting, domains, certificates and service renewals.
5.  Manage credentials safely without storing plaintext secrets in the
    application database.
6.  Track mobile application builds and store releases.
7.  Understand recurring software, hosting and LLM expenditure.
8.  Maintain tasks and final delivery milestones.
9.  Keep company data under the owner's control through self-hosting and
    backups.
10. Provide a foundation for future integrations and multi-user access.

## 1.2 Out of scope for the initial MVP

The following are not required for the first release:

-   Multiple users and team collaboration.
-   Client-facing portals.
-   Timesheets and payroll.
-   Client invoicing and accounting.
-   Automated code deployment.
-   Full GitHub/GitLab synchronization.
-   Automated Google Play or App Store publishing.
-   AI-generated project summaries.
-   Native mobile application.
-   Microservices architecture.

These can be considered for later versions.

------------------------------------------------------------------------

# 2. Users and Access Model

## 2.1 Initial user

The initial release is designed for one user: the company owner /
administrator.

The owner can:

-   Create, view, edit and archive projects.
-   Manage all project tasks and milestones.
-   Create and edit documentation.
-   Maintain hosting and subscription records.
-   Manage deployment and mobile release records.
-   View reports and activity history.
-   Configure and execute backups.
-   Manage application settings.

## 2.2 Future access model

The database and application architecture should support future roles:

  Role              Intended permissions
  ----------------- -----------------------------------------
  Owner             Full access and system administration
  Administrator     Manage projects, tasks and settings
  Project Manager   Manage assigned projects and milestones
  Developer         View assigned projects and update tasks
  Viewer            Read-only access

Do not implement a complex permission system in the MVP, but avoid
hard-coding assumptions that prevent it later.

------------------------------------------------------------------------

# 3. Functional Requirements

## 3.1 Dashboard

**Requirement ID:** CPH-001\
**Priority:** Critical

The dashboard must provide a company-wide overview of project and
operational status.

### Required dashboard information

-   Total projects.
-   Active projects.
-   Projects in planning.
-   Completed projects.
-   Projects on hold.
-   Projects at risk.
-   Open tasks.
-   Tasks in progress.
-   Overdue tasks.
-   Upcoming milestones.
-   Upcoming subscription renewals.
-   Hosting and domain renewals.
-   Recent project activity.
-   Backup status.

### Dashboard widgets

1.  KPI summary cards.
2.  Project overview cards or table.
3.  Project development progress chart.
4.  Task summary.
5.  Upcoming milestone timeline.
6.  Alerts and reminders.
7.  Hosting and infrastructure summary.
8.  Subscription and expense summary.
9.  Recent activity feed.
10. Last successful backup indicator.

### Dashboard interactions

-   Search projects and tasks.
-   Filter project status and category.
-   Open a project detail view.
-   Open task details.
-   Create a project.
-   Create a task.
-   Add a milestone.
-   Open notifications.
-   Switch light/dark theme.
-   Navigate to other modules.

All dashboard figures must be calculated from actual application data
after backend integration. Sample values must be clearly identified as
demo data.

## 3.2 Project Management

**Requirement ID:** CPH-002\
**Priority:** Critical

Every project must have a unique project code and a dedicated workspace.

### Project master fields

  Field                Description
  -------------------- --------------------------------------
  Project ID           UUID
  Project code         Human-readable unique code
  Project name         Name of the application
  Description          Project summary
  Business objective   Purpose and expected outcome
  Project type         Web, mobile, SaaS, API, IoT or other
  Client               Internal or external client
  Status               Current lifecycle status
  Health               Green, amber or red
  Priority             Critical, high, medium or low
  Start date           Planned or actual start
  Target date          Expected delivery
  Completion date      Actual completion
  Repository URL       Git repository
  Production URL       Live application
  Staging URL          Staging environment
  Project owner        Responsible person
  Notes                Additional information
  Tags                 Search and classification tags
  Created date         Record creation timestamp
  Updated date         Last update timestamp

### Project statuses

-   Draft
-   Planning
-   Ready
-   In Progress
-   On Hold
-   Testing
-   Deployment
-   Live
-   Maintenance
-   Archived

### Project health

-   **Green:** On track.
-   **Amber:** At risk, delayed or requiring attention.
-   **Red:** Blocked or significantly overdue.

Project status and health are separate values. A project can be In
Progress and still be At Risk.

### Project categories

-   Web application.
-   Mobile application.
-   SaaS product.
-   Website.
-   API / backend service.
-   IoT / embedded application.
-   Internal tool.
-   Other.

### Project workspace tabs

-   Overview.
-   Requirements.
-   Technical architecture.
-   Technology stack.
-   Documentation.
-   Development phases.
-   Roadmap.
-   Tasks.
-   Milestones.
-   Hosting and infrastructure.
-   Build and deployment.
-   Mobile application details.
-   Credential references.
-   Activity history.
-   Project settings.

### Project operations

-   Create project.
-   Edit project.
-   View project.
-   Archive project.
-   Restore archived project.
-   Search and filter projects.
-   Export project information.
-   Link projects to shared hosting services and subscriptions.

Deleting or archiving a project must not accidentally delete shared
hosting accounts, subscriptions or credentials used by other projects.

## 3.3 README and Documentation Management

**Requirement ID:** CPH-003\
**Priority:** Critical

The system must maintain structured project documentation.

### Standard README sections

1.  Project overview.
2.  Business objectives.
3.  Key features.
4.  Technology stack.
5.  System architecture.
6.  Repository structure.
7.  Prerequisites.
8.  Local installation.
9.  Development setup.
10. Environment configuration.
11. Build instructions.
12. Testing instructions.
13. Deployment instructions.
14. Hosting and infrastructure.
15. API documentation.
16. Database information.
17. Release history.
18. Known issues.
19. Troubleshooting.
20. Roadmap.
21. Important links.

### Documentation categories

-   Business requirements.
-   Functional requirements.
-   Technical architecture.
-   Database design.
-   API documentation.
-   Development guide.
-   Coding standards.
-   Build guide.
-   Deployment guide.
-   Rollback guide.
-   Hosting details.
-   Environment setup.
-   Testing guide.
-   Mobile publishing guide.
-   Operations and maintenance.
-   Release notes.
-   Troubleshooting.

### Documentation functionality

-   Create and edit Markdown documents.
-   Upload existing Markdown and PDF files.
-   Markdown preview.
-   Search document titles and content.
-   Link documents to projects.
-   Categorize documents.
-   Maintain revision history.
-   Restore an earlier document version.
-   Export project documentation.
-   Generate a README using a project template.
-   Show documentation completeness.
-   Attach documents to phases, tasks and milestones.

### Suggested documentation folder structure

``` text
project-name/
├── README.md
├── docs/
│   ├── requirements.md
│   ├── architecture.md
│   ├── database-schema.md
│   ├── api-documentation.md
│   ├── development-guide.md
│   ├── build-guide.md
│   ├── deployment-guide.md
│   ├── hosting-details.md
│   ├── environment-setup.md
│   ├── testing-guide.md
│   ├── release-notes.md
│   └── roadmap.md
├── deployment/
│   ├── staging.md
│   ├── production.md
│   └── rollback.md
└── .env.example
```

Do not store actual passwords, API secrets, private keys or production
environment files in README files or Git repositories.

## 3.4 Technical Architecture and Technology Stack

**Requirement ID:** CPH-004\
**Priority:** High

Maintain the technical design of each project.

### Architecture information

-   Architecture overview.
-   Frontend architecture.
-   Backend architecture.
-   Database architecture.
-   API communication.
-   Authentication and authorization.
-   External integrations.
-   Infrastructure topology.
-   Data flow.
-   Deployment topology.
-   Architecture diagrams.
-   Technical decisions and trade-offs.

### Technology inventory

Each project can have multiple technologies with category and version.

Examples:

-   Frontend: React, Next.js, React Native.
-   Backend: Node.js, NestJS, .NET.
-   Database: PostgreSQL, MongoDB, Firebase.
-   Hosting: AWS, Azure, Hostinger, Vercel.
-   Build: Webpack, Vite, Turbopack.
-   Testing: Jest, Vitest, Playwright.
-   DevOps: Docker, GitHub Actions, Jenkins.

## 3.5 Development Phases

**Requirement ID:** CPH-005\
**Priority:** Critical

Each project must support multiple development phases.

### Default phase template

  -----------------------------------------------------------------------
  Order                   Phase                   Typical deliverables
  ----------------------- ----------------------- -----------------------
  1                       Requirement Analysis    Scope, requirements and
                                                  acceptance criteria

  2                       UI/UX Design            Wireframes, design
                                                  system and approved
                                                  screens

  3                       Architecture and Setup  Architecture,
                                                  repository and
                                                  infrastructure

  4                       Development             Frontend, backend and
                                                  integrations

  5                       Testing and QA          Unit, integration and
                                                  acceptance testing

  6                       Deployment              Staging, production and
                                                  release

  7                       Maintenance             Monitoring, fixes and
                                                  enhancements
  -----------------------------------------------------------------------

Phases must be configurable. A project may add, remove or reorder
phases.

### Phase fields

-   Phase name.
-   Description.
-   Sequence.
-   Status.
-   Planned start.
-   Planned finish.
-   Actual start.
-   Actual finish.
-   Progress percentage.
-   Deliverables.
-   Acceptance criteria.
-   Dependencies.
-   Related tasks.
-   Blockers.
-   Notes.

### Phase statuses

-   Pending.
-   In Progress.
-   Blocked.
-   Completed.
-   Cancelled.

Progress must be between 0 and 100 percent. The system should
distinguish manually entered progress from progress calculated using
task completion.

## 3.6 Roadmap Management

**Requirement ID:** CPH-006\
**Priority:** Critical

The roadmap must show the planned development and delivery timeline.

### Roadmap views

-   Timeline view.
-   Gantt-style view.
-   Milestone calendar.
-   Phase progress.
-   Project delivery summary.

### Roadmap information

-   Project.
-   Phase.
-   Milestone.
-   Planned start and finish.
-   Actual dates.
-   Dependencies.
-   Current progress.
-   Delivery status.
-   Risk and blocker information.

The roadmap must identify overdue and at-risk work.

## 3.7 Task Management

**Requirement ID:** CPH-007\
**Priority:** Critical

Tasks can be created globally or within a project.

### Task fields

-   Task ID.
-   Project.
-   Phase.
-   Milestone.
-   Title.
-   Description.
-   Priority.
-   Status.
-   Planned start date.
-   Due date.
-   Completion date.
-   Estimated hours.
-   Actual hours.
-   Dependencies.
-   Tags.
-   Notes.
-   Created timestamp.
-   Updated timestamp.

### Task statuses

-   Backlog.
-   To Do.
-   In Progress.
-   Review.
-   Blocked.
-   Done.
-   Cancelled.

### Task priorities

-   Critical.
-   High.
-   Medium.
-   Low.

### Task views

-   Kanban board.
-   List view.
-   Calendar.
-   Timeline.
-   Group by project.
-   Group by status.
-   Overdue tasks.
-   Upcoming tasks.
-   Completed tasks.

### Task operations

-   Create and edit task.
-   Change status.
-   Change priority.
-   Set due date.
-   Link to a phase and milestone.
-   Define dependencies.
-   Add completion notes.
-   Filter and search.
-   Mark task complete.

### Final milestone rules

Each active project should have a final delivery milestone.

The final milestone should support mandatory acceptance criteria. It
should not be marked complete while mandatory criteria remain incomplete
unless the owner performs an explicit override with a recorded reason.

## 3.8 Milestone Management

**Requirement ID:** CPH-008\
**Priority:** Critical

Milestones represent significant project delivery points.

### Milestone fields

-   Milestone name.
-   Project.
-   Description.
-   Due date.
-   Status.
-   Priority.
-   Is final milestone.
-   Acceptance criteria.
-   Related tasks.
-   Completion timestamp.
-   Notes.

### Milestone statuses

-   Pending.
-   In Progress.
-   At Risk.
-   Completed.
-   Cancelled.

### Standard final delivery checklist

-   Development tasks completed.
-   Code review completed.
-   Unit tests completed.
-   Integration tests completed.
-   QA approval received.
-   UAT completed where applicable.
-   Production deployment completed.
-   Domain and SSL verified.
-   Monitoring configured.
-   Backup verified.
-   Documentation updated.
-   Handover completed.

## 3.9 Hosting and Infrastructure Management

**Requirement ID:** CPH-009\
**Priority:** Critical

Maintain centralized hosting information. One hosting account or service
may be shared by multiple projects.

### Provider examples

-   AWS.
-   Azure.
-   Hostinger.
-   DigitalOcean.
-   Vercel.
-   Netlify.
-   Firebase.
-   MongoDB Atlas.
-   Cloudflare.

### Hosting account fields

-   Provider.
-   Account name.
-   Account email.
-   Account identifier.
-   Plan.
-   Billing cycle.
-   Renewal date.
-   Account reference.
-   Notes.

### Hosting service fields

-   Hosting account.
-   Service name.
-   Service type.
-   Domain.
-   Server IP.
-   Operating system.
-   CPU.
-   RAM.
-   Storage.
-   Database service.
-   DNS provider.
-   SSL provider.
-   SSL expiry.
-   Backup strategy.
-   Monitoring URL.
-   Service status.
-   Renewal date.
-   Cost and currency.

### Hosting functionality

-   Link one service to multiple projects.
-   Link multiple services to one project.
-   Track renewals and expiry.
-   Store configuration documents.
-   Record server and service notes.
-   Show active, inactive and expired services.
-   Provide renewal alerts.

## 3.10 Credential Management

**Requirement ID:** CPH-010\
**Priority:** Critical

The dashboard must provide an inventory of company credentials and
references to a separate secure password manager.

### Credential categories

-   Hosting.
-   Domain registrar.
-   Server / SSH.
-   Database.
-   GitHub / GitLab.
-   Firebase.
-   Google Play.
-   Apple Developer.
-   Email.
-   API keys.
-   Payment gateways.
-   LLM providers.
-   Other services.

### Credential metadata

-   Credential name.
-   Provider.
-   Category.
-   Login URL.
-   Account email.
-   Associated project.
-   Vault provider.
-   Vault item reference.
-   Notes.
-   Last verified date.

### Security requirements

-   Never store plaintext passwords in PostgreSQL.
-   Never store private keys or API secrets in ordinary documentation.
-   Integrate a separate password vault, such as Bitwarden or a
    compatible self-hosted vault.
-   Store only the vault item reference in Company Project Hub.
-   Protect access with authentication.
-   Do not log secret values.
-   Encrypt backups.
-   Use private network or VPN access for sensitive administration.
-   Keep recovery information securely offline.

## 3.11 Build and Deployment Management

**Requirement ID:** CPH-011\
**Priority:** Critical

Maintain build and deployment information for every project.

### Environments

-   Local.
-   Development.
-   Staging.
-   Production.

### Build guide fields

-   Runtime and version.
-   Prerequisites.
-   Dependency installation.
-   Build commands.
-   Build output location.
-   Configuration requirements.
-   Testing commands.
-   Troubleshooting notes.

### Deployment guide fields

-   Target environment.
-   Hosting service.
-   Deployment method.
-   Required configuration references.
-   Deployment steps.
-   Verification steps.
-   Rollback steps.
-   Monitoring checks.
-   Last reviewed date.

### Deployment history fields

-   Project.
-   Environment.
-   Version.
-   Build identifier.
-   Deployment date.
-   Result.
-   Deployed by.
-   Notes.
-   Related release.
-   Rollback reference.

Deployment instructions and actual deployment records must be maintained
separately.

## 3.12 Mobile Application Management

**Requirement ID:** CPH-012\
**Priority:** High

This module is available for mobile projects.

### Android application information

-   Application name.
-   Package name.
-   Google Play application ID.
-   Developer account reference.
-   Account email.
-   App signing configuration.
-   Upload key reference.
-   Keystore backup reference.
-   Version name.
-   Version code.
-   Build location.
-   Privacy policy URL.
-   Store listing.
-   Screenshots.
-   Data safety status.

### Android release stages

-   Development build.
-   Signed build.
-   Internal testing.
-   Closed testing.
-   Open testing where applicable.
-   Production.
-   Store review.
-   Published.

### iOS application information

-   Application name.
-   Bundle identifier.
-   Apple Developer account reference.
-   App Store Connect app ID.
-   Signing certificate reference.
-   Provisioning profile reference.
-   TestFlight configuration.
-   Build version.
-   Review status.
-   Production status.

Never store signing private keys or keystore passwords in the
application database or ordinary documentation.

## 3.13 LLM and Software Subscription Management

**Requirement ID:** CPH-013\
**Priority:** High

Maintain a company-wide register of AI, development, design and software
subscriptions.

### Subscription categories

-   LLM / AI tools.
-   Developer tools.
-   Design tools.
-   Hosting.
-   Database services.
-   Productivity software.
-   Monitoring.
-   Other services.

### Example providers

-   ChatGPT.
-   Claude.
-   GitHub Copilot.
-   Cursor.
-   Lovable.
-   Figma.
-   Vercel.
-   AWS.
-   Other company services.

### Subscription fields

-   Provider.
-   Product.
-   Category.
-   Plan.
-   Account email.
-   Owner.
-   Billing amount.
-   Currency.
-   Billing cycle.
-   Billing date.
-   Renewal date.
-   Number of seats.
-   Usage notes.
-   Status.
-   Invoice attachment.
-   Linked projects.

### Subscription reporting

-   Monthly recurring expenditure.
-   Annual recurring expenditure.
-   AI tool expenditure.
-   Hosting expenditure.
-   Development tool expenditure.
-   Upcoming renewals.
-   Cancelled subscriptions.
-   Project-wise allocation.

## 3.14 Expenses and Renewals

**Requirement ID:** CPH-014\
**Priority:** Medium

Track operational expenses not covered by subscriptions.

### Expense fields

-   Expense name.
-   Category.
-   Amount.
-   Currency.
-   Date.
-   Provider.
-   Project association.
-   Invoice attachment.
-   Notes.

### Renewal tracking

-   Domain renewal.
-   Hosting renewal.
-   SSL renewal.
-   LLM subscription renewal.
-   Software subscription renewal.
-   Certificate renewal.

Provide configurable reminders, such as 30, 15 and 7 days before
renewal.

## 3.15 Reports and Analytics

**Requirement ID:** CPH-015\
**Priority:** Medium

Required reports:

-   Project portfolio overview.
-   Project health report.
-   Project status distribution.
-   Development phase progress.
-   Open and overdue tasks.
-   Upcoming milestones.
-   Project delivery history.
-   Hosting inventory.
-   Upcoming infrastructure renewals.
-   Subscription expenditure.
-   Monthly and annual expenses.
-   Documentation completeness.
-   Backup history.

Export options:

-   CSV.
-   JSON.
-   Markdown.
-   PDF for printable reports where required.

## 3.16 Activity History

**Requirement ID:** CPH-016\
**Priority:** High

Maintain an audit trail for important operations.

Log:

-   Project creation and updates.
-   Status changes.
-   Task creation and completion.
-   Milestone changes.
-   Document revisions.
-   Deployment records.
-   Hosting changes.
-   Subscription updates.
-   Backup and restore operations.
-   Security-sensitive metadata changes.

Activity entries should include timestamp, user, entity type, entity ID,
action and a safe description.

Never include secret values in activity logs.

## 3.17 Backup and Restore

**Requirement ID:** CPH-017\
**Priority:** Critical

The system must support reliable backup and restoration.

### Backup scope

-   PostgreSQL database.
-   Uploaded documents.
-   Project attachments.
-   Application configuration needed for recovery.
-   Vault backup references or separately managed vault backup,
    according to the vault's supported recovery process.

### Backup requirements

-   Automated daily database backup.
-   Automated file backup.
-   Encrypted backup archives.
-   Backup history.
-   Backup size and status.
-   Retention policy.
-   Separate physical or offsite backup destination.
-   Restore procedure.
-   Restore verification.

Do not treat a backup as successful until the required files and
database dump have been verified.

------------------------------------------------------------------------

# 4. Non-Functional Requirements

## 4.1 Performance

-   Dashboard should load within approximately two seconds under normal
    local conditions.
-   Use pagination for large task and project lists.
-   Use database indexes for common filters.
-   Avoid loading large document attachments until requested.
-   Use optimized frontend bundles.

## 4.2 Security

-   Argon2id password hashing.
-   Secure HTTP-only session cookies.
-   CSRF protection where applicable.
-   Login rate limiting.
-   Optional TOTP two-factor authentication.
-   Session expiration.
-   Input validation and output encoding.
-   Secure file upload validation.
-   Least-privilege service access.
-   No plaintext secrets in logs or database.
-   Dependency and security updates.

## 4.3 Reliability

-   Database transactions for multi-record operations.
-   Persistent Docker volumes.
-   Automated backups.
-   Tested restoration.
-   Health checks.
-   Error logging without secret values.
-   Clear error messages.

## 4.4 Usability

-   Responsive desktop-first layout.
-   Light and dark themes.
-   Consistent navigation.
-   Global search.
-   Keyboard shortcuts.
-   Accessible forms.
-   Clear status and priority indicators.
-   Confirmation for destructive actions.
-   Automatic draft saving where appropriate.

## 4.5 Scalability

The initial release should comfortably support hundreds of projects and
thousands of tasks, with a database design that can support future users
and integrations.

------------------------------------------------------------------------

# 5. Technical Architecture

## 5.1 Recommended technology stack

  Layer            Technology
  ---------------- -------------------------------------------
  Frontend         Next.js, React, TypeScript
  UI               Tailwind CSS, shadcn/ui
  Icons            Lucide React
  Backend          NestJS
  API              REST
  Database         PostgreSQL
  ORM              Prisma
  Validation       Zod or class-validator
  Authentication   Secure session-based authentication
  Charts           Recharts
  Documentation    Markdown editor
  File storage     Local filesystem
  Containers       Docker Compose
  Reverse proxy    Nginx
  Monitoring       Uptime Kuma
  Backup           PostgreSQL dump and encrypted file backup

Redis and background-job infrastructure can be added when recurring
notifications or heavier asynchronous workloads are required.

## 5.2 Architecture style

Use a **modular monolith**.

The frontend and backend should be logically separated, but deployed as
a small number of services.

### Main backend modules

-   Authentication.
-   Projects.
-   Technologies.
-   Environments.
-   Phases.
-   Roadmaps.
-   Tasks.
-   Milestones.
-   Documents.
-   Hosting.
-   Credentials.
-   Deployments.
-   Mobile applications.
-   Subscriptions.
-   Expenses.
-   Reports.
-   Activity.
-   Backups.
-   Settings.

## 5.3 Repository structure

``` text
company-project-hub/
├── apps/
│   ├── web/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── services/
│   │   └── styles/
│   └── api/
│       ├── src/
│       │   ├── auth/
│       │   ├── projects/
│       │   ├── tasks/
│       │   ├── milestones/
│       │   ├── documents/
│       │   ├── hosting/
│       │   ├── credentials/
│       │   ├── deployments/
│       │   ├── mobile/
│       │   ├── subscriptions/
│       │   ├── expenses/
│       │   ├── reports/
│       │   └── backups/
│       └── prisma/
├── packages/
│   ├── shared-types/
│   ├── validation/
│   └── ui/
├── infrastructure/
│   ├── docker/
│   ├── nginx/
│   └── backup/
├── docs/
│   ├── architecture.md
│   ├── database-design.md
│   ├── api-specification.md
│   ├── security.md
│   └── deployment.md
├── docker-compose.yml
├── .env.example
├── package.json
└── README.md
```

------------------------------------------------------------------------

# 6. Database Requirements and Schema

## 6.1 Database conventions

-   PostgreSQL is the primary relational database.
-   Use UUID primary keys.
-   Use `TIMESTAMPTZ` for timestamps.
-   Use `DATE` for date-only fields such as due dates.
-   Use `NUMERIC` for financial amounts.
-   Use foreign keys for relationships.
-   Use JSONB only for flexible metadata and structured acceptance
    criteria.
-   Store uploaded file metadata in PostgreSQL and file content on disk.
-   Add indexes to foreign keys, statuses and date fields.
-   Use migrations for all schema changes.
-   Use soft deletion for important records where recovery is required.

## 6.2 Required tables

  Table                   Purpose
  ----------------------- ---------------------------------------------
  users                   Owner and future user accounts
  projects                Project master records
  project_technologies    Project technology stack
  project_environments    Local, development, staging and production
  project_phases          Development phases
  milestones              Project milestones and final delivery
  tasks                   Tasks and work items
  task_dependencies       Task dependency relationships
  documents               Documentation records
  document_versions       Documentation revision history
  hosting_accounts        Provider accounts
  hosting_services        Individual hosting services
  project_hosting         Project-to-hosting mapping
  credentials             Vault references and credential metadata
  project_credentials     Project-to-credential mapping
  deployments             Deployment history
  deployment_guides       Build, deployment and rollback instructions
  mobile_apps             Android and iOS app details
  mobile_releases         Mobile release history
  subscriptions           LLM and software subscriptions
  subscription_projects   Subscription allocation by project
  subscription_invoices   Invoice metadata
  expenses                Other company expenses
  activity_logs           Audit and activity history
  attachments             File metadata
  system_settings         Application settings
  backups                 Backup history

## 6.3 Core entity relationships

``` text
USERS
  └── PROJECTS
       ├── PROJECT_TECHNOLOGIES
       ├── PROJECT_ENVIRONMENTS
       ├── PROJECT_PHASES
       │    └── TASKS
       ├── MILESTONES
       │    └── TASKS
       ├── DOCUMENTS
       │    └── DOCUMENT_VERSIONS
       ├── PROJECT_HOSTING
       │    └── HOSTING_SERVICES
       │         └── HOSTING_ACCOUNTS
       ├── PROJECT_CREDENTIALS
       │    └── CREDENTIALS
       ├── DEPLOYMENTS
       ├── DEPLOYMENT_GUIDES
       ├── MOBILE_APPS
       │    └── MOBILE_RELEASES
       └── SUBSCRIPTION_PROJECTS
            └── SUBSCRIPTIONS
```

## 6.4 Core SQL schema

The following is the initial database foundation. Additional tables
should be created through subsequent Prisma migrations.

``` sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(30) DEFAULT 'OWNER',
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code VARCHAR(30) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  project_type VARCHAR(30) NOT NULL,
  client_name VARCHAR(200),
  status VARCHAR(30) DEFAULT 'DRAFT',
  health VARCHAR(20) DEFAULT 'GREEN',
  priority VARCHAR(20) DEFAULT 'MEDIUM',
  start_date DATE,
  target_date DATE,
  completed_at TIMESTAMPTZ,
  repository_url TEXT,
  production_url TEXT,
  staging_url TEXT,
  notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE project_technologies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id)
    ON DELETE CASCADE,
  category VARCHAR(50) NOT NULL,
  technology_name VARCHAR(100) NOT NULL,
  version VARCHAR(50)
);

CREATE TABLE project_phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id)
    ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  sequence INTEGER NOT NULL,
  status VARCHAR(30) DEFAULT 'PENDING',
  progress INTEGER DEFAULT 0
    CHECK (progress BETWEEN 0 AND 100),
  planned_start DATE,
  planned_end DATE,
  actual_start DATE,
  actual_end DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id)
    ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  due_date DATE,
  completed_at TIMESTAMPTZ,
  status VARCHAR(30) DEFAULT 'PENDING',
  is_final BOOLEAN DEFAULT FALSE,
  acceptance_criteria JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id)
    ON DELETE CASCADE,
  phase_id UUID REFERENCES project_phases(id),
  milestone_id UUID REFERENCES milestones(id),
  title VARCHAR(250) NOT NULL,
  description TEXT,
  status VARCHAR(30) DEFAULT 'TODO',
  priority VARCHAR(20) DEFAULT 'MEDIUM',
  planned_start DATE,
  due_date DATE,
  completed_at TIMESTAMPTZ,
  estimated_hours NUMERIC(8,2),
  actual_hours NUMERIC(8,2),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id)
    ON DELETE CASCADE,
  title VARCHAR(250) NOT NULL,
  category VARCHAR(50) NOT NULL,
  format VARCHAR(20) DEFAULT 'MARKDOWN',
  file_path TEXT,
  content TEXT,
  version INTEGER DEFAULT 1,
  is_published BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE hosting_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider VARCHAR(100) NOT NULL,
  account_name VARCHAR(200),
  account_email VARCHAR(255),
  account_reference TEXT,
  billing_cycle VARCHAR(30),
  renewal_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  category VARCHAR(50) NOT NULL,
  provider VARCHAR(100),
  login_url TEXT,
  account_email VARCHAR(255),
  vault_provider VARCHAR(100),
  vault_item_reference TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider VARCHAR(150) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  category VARCHAR(50),
  account_email VARCHAR(255),
  plan_name VARCHAR(100),
  amount NUMERIC(12,2),
  currency VARCHAR(3) DEFAULT 'INR',
  billing_cycle VARCHAR(20),
  billing_date DATE,
  renewal_date DATE,
  status VARCHAR(30) DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  project_id UUID REFERENCES projects(id),
  entity_type VARCHAR(50) NOT NULL,
  entity_id UUID,
  action VARCHAR(50) NOT NULL,
  description TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

## 6.5 Additional schema fields and tables

  -----------------------------------------------------------------------
  Table                               Important fields
  ----------------------------------- -----------------------------------
  project_environments                project_id, name, base_url,
                                      variables_reference

  hosting_services                    hosting_account_id, service_type,
                                      domain, server_ip, renewal_date,
                                      ssl_expiry

  project_hosting                     project_id, hosting_service_id

  project_credentials                 project_id, credential_id, purpose

  task_dependencies                   task_id, depends_on_task_id

  document_versions                   document_id, version_number,
                                      content_snapshot

  deployment_guides                   project_id, environment,
                                      instructions, rollback_instructions

  deployments                         project_id, environment, version,
                                      deployed_at, result

  mobile_apps                         project_id, platform, package_id,
                                      store_app_id

  mobile_releases                     mobile_app_id, version_name,
                                      version_code, build_url, status

  subscription_projects               subscription_id, project_id,
                                      allocation_amount

  subscription_invoices               subscription_id, invoice_number,
                                      amount, file_id

  attachments                         project_id, entity_type, entity_id,
                                      storage_path

  expenses                            category, amount, currency,
                                      expense_date, project_id

  backups                             backup_type, file_path, size_bytes,
                                      status, completed_at
  -----------------------------------------------------------------------

### Database validation rules

-   Validate that phase, milestone and task references belong to the
    same project.
-   Prevent duplicate task dependencies and circular dependencies.
-   Prevent negative amounts and invalid financial values.
-   Validate project progress from 0 to 100.
-   Validate unique project codes.
-   Validate mobile package and bundle identifiers.
-   Use transactions for related record updates.
-   Preserve shared hosting and subscription records when a project is
    archived.

------------------------------------------------------------------------

# 7. Screen Architecture

## 7.1 Main application layout

The application should have:

1.  Collapsible left sidebar.
2.  Top navigation bar.
3.  Main content area.
4.  Global search.
5.  Notification area.
6.  User profile menu.

## 7.2 Navigation structure

### Overview

-   Dashboard.

### Project Management

-   All Projects.
-   Create Project.
-   Tasks.
-   Roadmap.
-   Milestones.

### Documentation

-   Technical Documents.
-   README Repository.
-   Build and Deployment Guides.

### Infrastructure

-   Hosting Accounts.
-   Servers.
-   Domains and SSL.
-   Credentials Vault.

### Mobile Applications

-   Mobile Apps.
-   Google Play Releases.
-   App Store Releases.

### Finance and Subscriptions

-   LLM Subscriptions.
-   Software Subscriptions.
-   Expenses.
-   Renewals.

### System

-   Reports.
-   Activity History.
-   Backups.
-   Settings.

## 7.3 Screen requirements

  Screen             Components
  ------------------ ----------------------------------------
  Login              Authentication and recovery
  Dashboard          KPIs, project health, alerts, activity
  Project Listing    Search, filters, status, create
  Project Detail     Overview and project tabs
  Project Editor     Project profile and technology stack
  Documentation      Markdown editor, preview and history
  Phase Management   Phase list, dates and progress
  Roadmap            Timeline, Gantt and milestones
  Task Board         Kanban, filters and task details
  Task Detail        Description, dates and dependencies
  Hosting            Providers, accounts and services
  Credentials        Vault reference inventory
  Deployment         Guides, environments and history
  Mobile Apps        Android and iOS configurations
  Mobile Releases    Build and publishing history
  Subscriptions      Provider, plan and renewals
  Expenses           Cost records and invoice attachments
  Reports            Charts, exports and filters
  Backups            Backup history and restore
  Settings           Account, security and integrations

## 7.4 Initial single-page dashboard

The first UI prototype should contain only the dashboard page.

### Dashboard header

-   Greeting.
-   Current date.
-   Global search.
-   Add Project.
-   Quick Actions.

### KPI cards

-   Total Projects.
-   Active Projects.
-   Completed Projects.
-   Open Tasks.
-   Overdue Tasks.
-   Upcoming Milestones.

### Main sections

1.  My Projects.
2.  Development Overview.
3.  My Tasks.
4.  Upcoming Milestones.
5.  Infrastructure Overview.
6.  Subscriptions and Expenses.
7.  Recent Activity.
8.  Alerts and Reminders.

### Initial frontend interactions

-   Sidebar collapse and expansion.
-   Theme toggle.
-   Global search.
-   Project filters.
-   Project grid/list toggle.
-   Project detail preview drawer.
-   Create Project modal.
-   Create Task modal.
-   Add Milestone modal.
-   Task status filters.
-   Notification popover.
-   Toast notifications.
-   Responsive mobile navigation.

Use mock data initially. Persist prototype changes in localStorage until
backend integration is introduced.

------------------------------------------------------------------------

# 8. API Requirements

Use REST endpoints with consistent response structures, pagination,
validation and error handling.

  Module          Endpoint
  --------------- --------------------------
  Projects        `/api/projects`
  Tasks           `/api/tasks`
  Phases          `/api/phases`
  Milestones      `/api/milestones`
  Documents       `/api/documents`
  Hosting         `/api/hosting`
  Credentials     `/api/credentials`
  Deployments     `/api/deployments`
  Mobile Apps     `/api/mobile-apps`
  Subscriptions   `/api/subscriptions`
  Expenses        `/api/expenses`
  Reports         `/api/reports`
  Backups         `/api/backups`
  Dashboard       `/api/dashboard/summary`

### Example project operations

``` text
GET    /api/projects
POST   /api/projects
GET    /api/projects/:id
PATCH  /api/projects/:id
DELETE /api/projects/:id

GET    /api/projects/:id/tasks
POST   /api/projects/:id/tasks

GET    /api/projects/:id/documents
POST   /api/projects/:id/documents

GET    /api/projects/:id/milestones
POST   /api/projects/:id/milestones
```

Use OpenAPI / Swagger for API documentation.

------------------------------------------------------------------------

# 9. Local Deployment Architecture

## 9.1 Hosting environment

Deploy the application on an Ubuntu server using Docker Compose.

### Services

-   Nginx: reverse proxy.
-   Next.js: frontend.
-   NestJS: backend API.
-   PostgreSQL: relational database.
-   Local storage: uploaded documents and attachments.
-   Password vault: separate secure credential service.
-   Backup service: database and file backups.

## 9.2 Network and security

-   Expose only required application ports.
-   Keep PostgreSQL private to the Docker network.
-   Do not expose database administration publicly.
-   Restrict vault access.
-   Use HTTPS when accessed over a network.
-   Use a VPN for remote administration.
-   Store environment variables securely.
-   Persist application data outside disposable containers.

## 9.3 Backup strategy

Recommended initial policy:

-   Daily PostgreSQL backup.
-   Daily document and attachment backup.
-   Encrypted external backup.
-   Separate offsite backup.
-   Retain daily backups for 14 days.
-   Retain weekly backups for 8 weeks.
-   Retain monthly backups for 12 months, subject to available storage.

Test restore procedures regularly. A backup is not considered reliable
until restoration has been verified.

------------------------------------------------------------------------

# 10. Development Roadmap

## 10.1 Overall timeline

The initial implementation target is eight weeks for one developer,
assuming focused development and no major external integration blockers.

  Phase     Timeline   Deliverables
  --------- ---------- -----------------------------------
  Phase 1   Week 1     Foundation and project setup
  Phase 2   Week 2     Project management
  Phase 3   Week 3     Documentation management
  Phase 4   Week 4     Tasks, phases and milestones
  Phase 5   Week 5     Hosting and credentials
  Phase 6   Week 6     Deployment and mobile management
  Phase 7   Week 7     Subscriptions and reporting
  Phase 8   Week 8     Testing and production deployment

## 10.2 Phase 1 -- Foundation and Project Setup

**Timeline:** Week 1\
**Priority:** Critical

### Tasks

-   Initialize monorepo.
-   Configure Next.js and TypeScript.
-   Configure NestJS.
-   Configure Tailwind and shadcn/ui.
-   Establish design tokens.
-   Build sidebar and top navigation.
-   Build initial dashboard UI.
-   Set up PostgreSQL.
-   Configure Prisma.
-   Create initial database migrations.
-   Implement authentication.
-   Configure Docker Compose.
-   Establish error handling and logging.

### Deliverables

-   Working development environment.
-   Login screen.
-   Dashboard shell.
-   Database connection.
-   Authentication.
-   Initial Docker configuration.

### Acceptance criteria

-   Application starts successfully.
-   Owner can log in.
-   Database connection works.
-   Frontend and backend communicate.
-   Containers restart without data loss.

## 10.3 Phase 2 -- Project Management

**Timeline:** Week 2\
**Priority:** Critical

### Tasks

-   Create project database models.
-   Implement project CRUD APIs.
-   Create project listing UI.
-   Create project creation form.
-   Create project detail workspace.
-   Implement project status and health.
-   Implement technology stack management.
-   Add project search and filters.
-   Add archive and restore operations.

### Deliverables

-   Project management module.
-   Project overview.
-   Project detail interface.
-   Project search.

### Acceptance criteria

-   Create and edit projects.
-   Search and filter projects.
-   Update project status and health.
-   Archive and restore projects.
-   Link technologies to projects.

## 10.4 Phase 3 -- Documentation Management

**Timeline:** Week 3\
**Priority:** Critical

### Tasks

-   Create document models.
-   Build Markdown editor.
-   Build Markdown preview.
-   Implement file upload.
-   Implement document categories.
-   Implement document search.
-   Implement revision history.
-   Create README templates.
-   Add document export.

### Deliverables

-   Documentation module.
-   README management.
-   Markdown editor.
-   File attachment management.

### Acceptance criteria

-   Create and edit documents.
-   Preview Markdown.
-   Upload supported files.
-   Maintain revision history.
-   Export project documentation.

## 10.5 Phase 4 -- Tasks, Phases and Milestones

**Timeline:** Week 4\
**Priority:** Critical

### Tasks

-   Implement development phases.
-   Implement roadmap data model.
-   Implement milestones.
-   Implement task CRUD.
-   Build Kanban board.
-   Build task list.
-   Implement dependencies.
-   Implement overdue detection.
-   Implement final milestone acceptance checklist.
-   Connect tasks to phases and milestones.

### Deliverables

-   Task management module.
-   Development phase management.
-   Roadmap.
-   Milestone tracking.

### Acceptance criteria

-   Create and update tasks.
-   Change task status.
-   Track due dates.
-   Display overdue tasks.
-   Link tasks to phases and milestones.
-   Prevent accidental completion of final milestones with outstanding
    mandatory criteria.

## 10.6 Phase 5 -- Hosting and Credential Management

**Timeline:** Week 5\
**Priority:** Critical

### Tasks

-   Create hosting account model.
-   Create hosting service model.
-   Implement project-to-hosting relationships.
-   Implement domain and SSL records.
-   Implement renewal tracking.
-   Create credential metadata model.
-   Integrate vault references.
-   Implement safe credential access links.
-   Add hosting overview dashboard.

### Deliverables

-   Hosting inventory.
-   Infrastructure management.
-   Credential reference inventory.

### Acceptance criteria

-   Register hosting accounts.
-   Link services to multiple projects.
-   Track domain and SSL expiry.
-   Maintain account email and service references.
-   No plaintext secrets stored in PostgreSQL.

## 10.7 Phase 6 -- Deployment and Mobile Management

**Timeline:** Week 6\
**Priority:** High

### Tasks

-   Create environment management.
-   Create build guide management.
-   Create deployment guide management.
-   Create rollback instructions.
-   Create deployment history.
-   Create mobile application models.
-   Create Android application details.
-   Create iOS application details.
-   Create release records.
-   Track signing configuration references.
-   Add mobile release status views.

### Deliverables

-   Build and deployment module.
-   Environment management.
-   Mobile application management.
-   Release history.

### Acceptance criteria

-   Maintain separate environment guides.
-   Record deployment outcomes.
-   Track rollback instructions.
-   Record Android package information.
-   Record iOS bundle information.
-   Track mobile release status and versions.

## 10.8 Phase 7 -- Subscriptions and Reports

**Timeline:** Week 7\
**Priority:** High

### Tasks

-   Create subscription model.
-   Create subscription-project allocation.
-   Implement billing and renewal dates.
-   Create invoice attachment support.
-   Create expense tracking.
-   Create recurring expense summaries.
-   Build subscription dashboard.
-   Build project health reports.
-   Build task and milestone reports.
-   Implement CSV and JSON exports.

### Deliverables

-   LLM subscription module.
-   Software subscription module.
-   Expense management.
-   Reports and analytics.

### Acceptance criteria

-   Add and edit subscriptions.
-   Track recurring billing.
-   View upcoming renewals.
-   View monthly and annual expenditure.
-   Export financial records.

## 10.9 Phase 8 -- Testing and Production Deployment

**Timeline:** Week 8\
**Priority:** Critical

### Tasks

-   Unit testing.
-   API integration testing.
-   UI testing.
-   Authentication security testing.
-   File upload validation.
-   Backup testing.
-   Restore testing.
-   Database migration testing.
-   Docker production configuration.
-   Nginx configuration.
-   HTTPS configuration where needed.
-   Monitoring setup.
-   Production deployment.
-   Documentation finalization.

### Deliverables

-   Tested production application.
-   Deployment documentation.
-   Backup and restore guide.
-   Security checklist.
-   Production release.

### Acceptance criteria

-   All critical workflows pass testing.
-   Authentication works securely.
-   Database and file storage persist.
-   Backup and restore are verified.
-   Production application is accessible.
-   No critical security issues remain.

------------------------------------------------------------------------

# 11. Detailed Milestone Register

  Milestone                                           Phase     Target
  --------------------------------------------------- --------- --------
  M1 -- Architecture and repository ready             Phase 1   Week 1
  M2 -- Dashboard and authentication ready            Phase 1   Week 1
  M3 -- Project module completed                      Phase 2   Week 2
  M4 -- Documentation module completed                Phase 3   Week 3
  M5 -- Task and roadmap module completed             Phase 4   Week 4
  M6 -- Hosting and credential references completed   Phase 5   Week 5
  M7 -- Deployment and mobile module completed        Phase 6   Week 6
  M8 -- Subscription and reporting completed          Phase 7   Week 7
  M9 -- QA and security approval                      Phase 8   Week 8
  M10 -- Production launch                            Phase 8   Week 8

Dates should be converted into actual calendar dates once the project
start date is approved.

------------------------------------------------------------------------

# 12. Testing Strategy

## 12.1 Unit testing

Test:

-   Project status transitions.
-   Project health calculations.
-   Task status transitions.
-   Overdue detection.
-   Milestone acceptance rules.
-   Subscription expense calculations.
-   Renewal date calculations.
-   Input validation.

## 12.2 API integration testing

Test:

-   Project CRUD.
-   Task CRUD.
-   Phase and milestone relationships.
-   Document uploads and downloads.
-   Hosting service relationships.
-   Subscription operations.
-   Authentication.
-   Access control.
-   Backup operations.

## 12.3 UI testing

Test:

-   Login.
-   Dashboard rendering.
-   Project search and filters.
-   Project creation.
-   Task status changes.
-   Document editor.
-   Responsive navigation.
-   Modal interactions.
-   Theme switching.

## 12.4 Security testing

Test:

-   Invalid login attempts.
-   Session expiration.
-   CSRF protection.
-   File upload validation.
-   SQL injection protection.
-   Cross-site scripting protection.
-   Secret leakage through API responses.
-   Secret leakage through logs.
-   Backup encryption.
-   Unauthorized access to private records.

------------------------------------------------------------------------

# 13. Production Readiness Checklist

## Application

-   [ ] Authentication configured.
-   [ ] Dashboard operational.
-   [ ] Project CRUD tested.
-   [ ] Documentation tested.
-   [ ] Task management tested.
-   [ ] Milestones tested.
-   [ ] Hosting inventory tested.
-   [ ] Vault references tested.
-   [ ] Deployment records tested.
-   [ ] Mobile release records tested.
-   [ ] Subscription tracking tested.

## Infrastructure

-   [ ] Ubuntu server ready.
-   [ ] Docker installed.
-   [ ] Docker Compose configured.
-   [ ] PostgreSQL persistent volume configured.
-   [ ] Application persistent storage configured.
-   [ ] Nginx configured.
-   [ ] HTTPS configured if required.
-   [ ] Internal service networking configured.
-   [ ] Monitoring configured.

## Data protection

-   [ ] Daily database backup configured.
-   [ ] File backup configured.
-   [ ] Encryption enabled.
-   [ ] External backup destination configured.
-   [ ] Restore procedure tested.
-   [ ] Recovery instructions documented.

------------------------------------------------------------------------

# 14. Version Roadmap

## Version 1.0 -- Core Company Project Hub

-   Dashboard.
-   Project management.
-   README and documentation.
-   Development phases.
-   Roadmap.
-   Task management.
-   Milestones.
-   Hosting inventory.
-   Credential vault references.
-   Build and deployment guides.
-   Mobile application records.
-   LLM and software subscription management.
-   Expenses and renewals.
-   Reports.
-   Backup and restore.

## Version 1.1 -- Automation and Integrations

-   GitHub integration.
-   Repository metadata.
-   Pull request and commit overview.
-   Automated renewal reminders.
-   More advanced project health calculations.
-   Scheduled backup notifications.
-   Improved Gantt and calendar views.

## Version 1.2 -- AI Assistant

-   Search project documentation using natural language.
-   Summarize project status.
-   Identify overdue work.
-   Generate documentation drafts.
-   Suggest missing documentation.
-   Summarize project activity.

AI features must use controlled access to company data and must not
expose credential secrets to external LLM services.

## Version 2.0 -- Team and Business Operations

-   Multiple users.
-   Role-based permissions.
-   Developer assignment.
-   Timesheets.
-   Client access.
-   Project profitability.
-   Client invoicing.
-   Advanced audit logs.
-   More advanced reporting.

------------------------------------------------------------------------

# 15. Key Product Decisions

  Area             Decision
  ---------------- ------------------------------------
  Product          Company Project Hub
  Architecture     Modular monolith
  Frontend         Next.js + TypeScript
  Backend          NestJS
  Database         PostgreSQL
  ORM              Prisma
  UI               Tailwind CSS + shadcn/ui
  Repository       Monorepo
  Deployment       Docker Compose
  Hosting          Self-hosted Ubuntu server
  Documentation    Markdown and database metadata
  File storage     Local filesystem
  Credentials      Separate password vault
  Authentication   Single owner initially
  Backup           Encrypted local and offsite copies
  Initial UI       Single-page dashboard

------------------------------------------------------------------------

# 16. Definition of Done

The initial product is considered complete when the owner can:

1.  Create and manage all company projects.
2.  Access each project's business and technical information.
3.  Maintain README and technical documentation.
4.  Track development phases and roadmaps.
5.  Manage tasks and dependencies.
6.  Track final delivery milestones.
7.  Maintain hosting, domain and infrastructure information.
8.  Access credentials through secure vault references.
9.  Retrieve build and deployment guides.
10. Record production deployments and rollback instructions.
11. Manage Android and iOS application details.
12. Track Google Play and App Store releases.
13. Maintain LLM and software subscriptions.
14. View company expenditure and upcoming renewals.
15. Review project health and delivery reports.
16. Back up and restore the complete application.

------------------------------------------------------------------------

# 17. Recommended Initial Execution Order

Start with the following implementation sequence:

1.  Establish the design system and dashboard shell.
2.  Implement authentication and database foundation.
3.  Implement project master and project workspace.
4.  Implement README and documentation.
5.  Implement phases, tasks, roadmap and milestones.
6.  Implement hosting and credential references.
7.  Implement deployment and mobile records.
8.  Implement subscriptions and expenses.
9.  Implement reporting, backups and production deployment.

**Important:** Do not start with every integration at once. Complete the
core project management workflow first, then introduce infrastructure
and operational modules.

**Product vision:** Company Project Hub should become the central
operating system for the company's software development projects,
technical knowledge and infrastructure operations.
