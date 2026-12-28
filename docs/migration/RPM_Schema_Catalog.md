# RPM schema catalog: source definitions checked against live column names

Site source commit `c6b8218affd0a143be4fe3eb45cd85133a6c6d74`. This catalog reconstructs SQLite DDL from the checked-in migrations and API table creation code, plus the three compatibility column additions. Live table names and column names were compared via the Sites database connector. Column types, defaults, indexes and foreign keys are **source-defined**, not independently inspected with production `PRAGMA`. Use a full D1 schema export to verify the production DDL.

## `ar_import_meta`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `columns_json` | `TEXT` | No | `'[]'` |  |
| `file_name` | `TEXT` | No | `''` |  |
| `sheet_name` | `TEXT` | No | `''` |  |
| `imported_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `sqlite_autoindex_ar_import_meta_1` (id) UNIQUE

**Foreign keys**

- None declared

## `ar_records`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `source_key` | `TEXT` | No | `''` |  |
| `customer` | `TEXT` | No | `''` |  |
| `invoice_number` | `TEXT` | No | `''` |  |
| `project` | `TEXT` | No | `''` |  |
| `project_manager_id` | `TEXT` | No | `''` |  |
| `invoice_date` | `TEXT` | No | `''` |  |
| `due_date` | `TEXT` | No | `''` |  |
| `original_amount` | `REAL` | No | `0` |  |
| `balance` | `REAL` | No | `0` |  |
| `paid_amount` | `REAL` | No | `0` |  |
| `status` | `TEXT` | No | `''` |  |
| `aging_bucket` | `TEXT` | No | `''` |  |
| `data_json` | `TEXT` | No | `'{}'` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `updated_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `ar_records_source_idx` (source_key) UNIQUE
- `sqlite_autoindex_ar_records_1` (id) UNIQUE

**Foreign keys**

- None declared

## `current_jobs`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_managers` | `TEXT` | No | `'[]'` |  |
| `superintendent_id` | `TEXT` | No | `''` |  |
| `client_name` | `TEXT` | No | `None` |  |
| `valuation` | `REAL` | No | `0` |  |
| `progress` | `REAL` | No | `0` |  |
| `job_update` | `TEXT` | No | `''` |  |
| `lod` | `TEXT` | No | `''` |  |
| `supplement_needed` | `TEXT` | No | `''` |  |
| `change_order` | `TEXT` | No | `''` |  |
| `payment_type` | `TEXT` | No | `''` |  |
| `location` | `TEXT` | No | `''` |  |
| `priority` | `TEXT` | No | `''` |  |
| `source_key` | `TEXT` | No | `''` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `updated_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `project_id` | `TEXT` | No | `''` |  |

**Indexes**

- `current_jobs_superintendent_idx` (superintendent_id)
- `current_jobs_source_idx` (source_key) UNIQUE
- `sqlite_autoindex_current_jobs_1` (id) UNIQUE

**Foreign keys**

- None declared

## `daily_report_photos`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `report_id` | `TEXT` | No | `None` |  |
| `project_id` | `TEXT` | No | `None` |  |
| `file_name` | `TEXT` | No | `None` |  |
| `storage_key` | `TEXT` | No | `None` |  |
| `content_type` | `TEXT` | No | `'image/jpeg'` |  |
| `size` | `INTEGER` | No | `0` |  |
| `uploaded_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `daily_report_photos_project_idx` (project_id)
- `daily_report_photos_report_idx` (report_id)
- `sqlite_autoindex_daily_report_photos_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `CASCADE`
- `report_id` → `daily_reports.id`; on delete `CASCADE`

## `daily_reports`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `report_date` | `TEXT` | No | `None` |  |
| `weather` | `TEXT` | No | `None` |  |
| `temperature` | `TEXT` | No | `''` |  |
| `crew_count` | `INTEGER` | No | `0` |  |
| `work_performed` | `TEXT` | No | `''` |  |
| `deliveries` | `TEXT` | No | `''` |  |
| `issues` | `TEXT` | No | `''` |  |
| `safety_clear` | `INTEGER` | No | `1` |  |
| `submitted_by` | `TEXT` | No | `None` |  |
| `submitted_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `daily_reports_project_idx` (project_id, report_date)
- `sqlite_autoindex_daily_reports_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `CASCADE`

## `design_concepts`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `''` |  |
| `title` | `TEXT` | No | `None` |  |
| `prompt` | `TEXT` | No | `None` |  |
| `room_type` | `TEXT` | No | `'Room'` |  |
| `style` | `TEXT` | No | `''` |  |
| `quality` | `TEXT` | No | `'medium'` |  |
| `source_storage_key` | `TEXT` | No | `None` |  |
| `source_file_name` | `TEXT` | No | `None` |  |
| `result_storage_key` | `TEXT` | No | `None` |  |
| `reference_keys_json` | `TEXT` | No | `'[]'` |  |
| `created_by` | `TEXT` | No | `None` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `design_concepts_creator_idx` (created_by, created_at)
- `design_concepts_project_idx` (project_id, created_at)
- `sqlite_autoindex_design_concepts_1` (id) UNIQUE

**Foreign keys**

- None declared

## `design_uploads`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `storage_key` | `TEXT` | No | `None` |  |
| `file_name` | `TEXT` | No | `None` |  |
| `content_type` | `TEXT` | No | `None` |  |
| `size` | `INTEGER` | No | `None` |  |
| `created_by` | `TEXT` | No | `None` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `design_uploads_creator_idx` (created_by, created_at)
- `sqlite_autoindex_design_uploads_1` (id) UNIQUE

**Foreign keys**

- None declared

## `documents`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `category` | `TEXT` | No | `None` |  |
| `title` | `TEXT` | No | `None` |  |
| `file_name` | `TEXT` | No | `None` |  |
| `storage_key` | `TEXT` | No | `None` |  |
| `content_type` | `TEXT` | No | `'application/octet-stream'` |  |
| `size` | `INTEGER` | No | `0` |  |
| `uploaded_by` | `TEXT` | No | `None` |  |
| `uploaded_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `documents_project_idx` (project_id)
- `sqlite_autoindex_documents_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `NO ACTION`

## `portal_notes`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `channel` | `TEXT` | No | `None` |  |
| `author_type` | `TEXT` | No | `None` |  |
| `author_name` | `TEXT` | No | `None` |  |
| `body` | `TEXT` | No | `None` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `updated_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `portal_notes_project_channel_idx` (project_id, channel, created_at)
- `sqlite_autoindex_portal_notes_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `CASCADE`

## `project_billing`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `entry_type` | `TEXT` | No | `'Billing'` |  |
| `reference` | `TEXT` | No | `''` |  |
| `description` | `TEXT` | No | `None` |  |
| `billed_amount` | `REAL` | No | `0` |  |
| `paid_amount` | `REAL` | No | `0` |  |
| `issue_date` | `TEXT` | No | `None` |  |
| `paid_date` | `TEXT` | No | `''` |  |
| `document_id` | `TEXT` | No | `''` |  |
| `created_by` | `TEXT` | No | `None` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `updated_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `due_date` | `TEXT` | No | `''` |  |

**Indexes**

- `project_billing_project_idx` (project_id, issue_date)
- `sqlite_autoindex_project_billing_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `CASCADE`

## `project_costs`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `cost_type` | `TEXT` | No | `None` |  |
| `trade` | `TEXT` | No | `''` |  |
| `vendor` | `TEXT` | No | `''` |  |
| `description` | `TEXT` | No | `None` |  |
| `amount` | `REAL` | No | `None` |  |
| `cost_date` | `TEXT` | No | `None` |  |
| `status` | `TEXT` | No | `'Committed'` |  |
| `created_by` | `TEXT` | No | `None` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `contract_applied` | `INTEGER` | No | `false` |  |

**Indexes**

- `project_costs_type_idx` (project_id, cost_type)
- `project_costs_project_idx` (project_id, cost_date)
- `sqlite_autoindex_project_costs_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `CASCADE`

## `project_members`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `project_id` | `TEXT` | No | `None` |  |
| `email` | `TEXT` | No | `None` |  |
| `access_level` | `TEXT` | No | `'Field'` |  |
| `assigned_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `project_members_email_idx` (email)
- `project_members_project_email_idx` (project_id, email) UNIQUE

**Foreign keys**

- `email` → `users.email`; on delete `CASCADE`
- `project_id` → `projects.id`; on delete `CASCADE`

## `project_milestones`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `trade` | `TEXT` | No | `''` |  |
| `title` | `TEXT` | No | `None` |  |
| `target_date` | `TEXT` | No | `''` |  |
| `status` | `TEXT` | No | `'Not Started'` |  |
| `notes` | `TEXT` | No | `''` |  |
| `sort_order` | `INTEGER` | No | `0` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `updated_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `project_milestones_project_idx` (project_id, sort_order)
- `sqlite_autoindex_project_milestones_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `CASCADE`

## `project_portals`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `portal_type` | `TEXT` | No | `None` |  |
| `recipient_name` | `TEXT` | No | `''` |  |
| `recipient_email` | `TEXT` | No | `''` |  |
| `token_hash` | `TEXT` | No | `None` |  |
| `permissions_json` | `TEXT` | No | `'{}'` |  |
| `active` | `INTEGER` | No | `true` |  |
| `expires_at` | `TEXT` | No | `''` |  |
| `created_by` | `TEXT` | No | `None` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `updated_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `last_accessed_at` | `TEXT` | No | `''` |  |

**Indexes**

- `project_portals_token_idx` (token_hash) UNIQUE
- `project_portals_project_type_idx` (project_id, portal_type) UNIQUE
- `sqlite_autoindex_project_portals_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `CASCADE`

## `projects`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `name` | `TEXT` | No | `None` |  |
| `address` | `TEXT` | No | `None` |  |
| `loss_type` | `TEXT` | No | `None` |  |
| `status` | `TEXT` | No | `'Pre-construction'` |  |
| `replacement_cost` | `REAL` | No | `None` |  |
| `actual_cash_value` | `REAL` | No | `None` |  |
| `target_start` | `TEXT` | No | `None` |  |
| `imported_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `measurements` | `TEXT` | No | `'{}'` |  |
| `superintendent_id` | `TEXT` | No | `''` |  |
| `job_number` | `TEXT` | No | `''` |  |
| `claim_number` | `TEXT` | No | `''` |  |
| `carrier` | `TEXT` | No | `''` |  |
| `project_managers` | `TEXT` | No | `'[]'` |  |
| `current_job_id` | `TEXT` | No | `''` |  |

**Indexes**

- `sqlite_autoindex_projects_1` (id) UNIQUE

**Foreign keys**

- None declared

## `revoked_users`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `email` | `TEXT` | No | `None` | PK |
| `display_name` | `TEXT` | No | `''` |  |
| `revoked_by` | `TEXT` | No | `''` |  |
| `revoked_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `sqlite_autoindex_revoked_users_1` (email) UNIQUE

**Foreign keys**

- None declared

## `schedule_assignments`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `job_number` | `TEXT` | No | `None` |  |
| `customer` | `TEXT` | No | `''` |  |
| `trade` | `TEXT` | No | `'OTHER'` |  |
| `crew_id` | `TEXT` | Yes | `None` |  |
| `start_date` | `TEXT` | Yes | `None` |  |
| `duration` | `INTEGER` | No | `1` |  |
| `scheduler` | `TEXT` | No | `'Unassigned'` |  |
| `color` | `TEXT` | No | `'OTHER'` |  |
| `notes` | `TEXT` | No | `''` |  |

**Indexes**

- `schedule_assignments_job_idx` (job_number)
- `schedule_assignments_date_idx` (start_date, crew_id)
- `sqlite_autoindex_schedule_assignments_1` (id) UNIQUE

**Foreign keys**

- `crew_id` → `schedule_crews.id`; on delete `SET NULL`

## `schedule_crews`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `name` | `TEXT` | No | `None` |  |
| `trade` | `TEXT` | No | `'Field crew'` |  |
| `sort_order` | `INTEGER` | No | `0` |  |

**Indexes**

- `sqlite_autoindex_schedule_crews_1` (id) UNIQUE

**Foreign keys**

- None declared

## `schedule_jobs`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `job_number` | `TEXT` | No | `None` |  |
| `customer_name` | `TEXT` | No | `''` |  |
| `address` | `TEXT` | No | `''` |  |

**Indexes**

- `schedule_jobs_number_idx` (job_number) UNIQUE
- `sqlite_autoindex_schedule_jobs_1` (id) UNIQUE

**Foreign keys**

- None declared

## `schedule_meta`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `key` | `TEXT` | No | `None` | PK |
| `value` | `TEXT` | No | `''` |  |

**Indexes**

- `sqlite_autoindex_schedule_meta_1` (key) UNIQUE

**Foreign keys**

- None declared

## `scope_imports`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `document_id` | `TEXT` | No | `None` |  |
| `import_type` | `TEXT` | No | `None` |  |
| `replacement_cost` | `REAL` | No | `0` |  |
| `actual_cash_value` | `REAL` | No | `0` |  |
| `item_count` | `INTEGER` | No | `0` |  |
| `imported_by` | `TEXT` | No | `None` |  |
| `imported_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `scope_imports_project_idx` (project_id, import_type)
- `scope_imports_document_idx` (document_id) UNIQUE
- `sqlite_autoindex_scope_imports_1` (id) UNIQUE

**Foreign keys**

- `document_id` → `documents.id`; on delete `CASCADE`
- `project_id` → `projects.id`; on delete `CASCADE`

## `tasks`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `id` | `TEXT` | No | `None` | PK |
| `project_id` | `TEXT` | No | `None` |  |
| `source_line_item` | `INTEGER` | No | `None` |  |
| `room` | `TEXT` | No | `None` |  |
| `trade` | `TEXT` | No | `None` |  |
| `description` | `TEXT` | No | `None` |  |
| `quantity` | `REAL` | Yes | `None` |  |
| `unit` | `TEXT` | No | `''` |  |
| `budget` | `REAL` | No | `None` |  |
| `status` | `TEXT` | No | `'Not Started'` |  |
| `priority` | `TEXT` | No | `'Normal'` |  |
| `assigned_to` | `TEXT` | No | `''` |  |
| `planned_start` | `TEXT` | No | `None` |  |
| `planned_finish` | `TEXT` | No | `None` |  |
| `updated_by` | `TEXT` | No | `''` |  |
| `updated_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `unit_price` | `REAL` | No | `0` |  |
| `tax` | `REAL` | No | `0` |  |
| `overhead_profit` | `REAL` | No | `0` |  |
| `depreciation` | `REAL` | No | `0` |  |
| `actual_cash_value` | `REAL` | No | `0` |  |
| `source_document_id` | `TEXT` | No | `''` |  |
| `source_type` | `TEXT` | No | `'Estimate'` |  |

**Indexes**

- `sqlite_autoindex_tasks_1` (id) UNIQUE

**Foreign keys**

- `project_id` → `projects.id`; on delete `NO ACTION`

## `user_invitations`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `email` | `TEXT` | No | `None` | PK |
| `token_hash` | `TEXT` | No | `None` |  |
| `invitation_code` | `TEXT` | No | `None` |  |
| `expires_at` | `TEXT` | No | `None` |  |
| `created_by` | `TEXT` | No | `None` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |
| `used_at` | `TEXT` | No | `''` |  |

**Indexes**

- `user_invitations_token_idx` (token_hash) UNIQUE
- `sqlite_autoindex_user_invitations_1` (email) UNIQUE

**Foreign keys**

- `email` → `users.email`; on delete `CASCADE`

## `users`

| Column | SQLite type | Nullable | Default | Key |
| --- | --- | --- | --- | --- |
| `email` | `TEXT` | No | `None` | PK |
| `display_name` | `TEXT` | No | `None` |  |
| `role` | `TEXT` | No | `'Field Crew'` |  |
| `active` | `INTEGER` | No | `true` |  |
| `created_at` | `TEXT` | No | `CURRENT_TIMESTAMP` |  |

**Indexes**

- `sqlite_autoindex_users_1` (email) UNIQUE

**Foreign keys**

- None declared
