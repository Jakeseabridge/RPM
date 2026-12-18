"""Export R2 objects and a D1-linked manifest. Requires boto3.

Usage: python RPM_R2_Export_Helper.py --d1-sql d1/all.sql --output rpm_export
Environment: R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID,
             R2_SECRET_ACCESS_KEY (never put credentials in source or logs).
"""
import argparse
import csv
import hashlib
import json
import os
import sqlite3
from pathlib import Path, PurePosixPath


def references(connection):
    refs = {}

    def add(key, project, table, record):
        if key:
            refs.setdefault(str(key), []).append((str(project or ''), table, str(record)))

    for row in connection.execute('SELECT id, project_id, storage_key FROM documents'):
        add(row[2], row[1], 'documents', row[0])
    for row in connection.execute('SELECT id, project_id, storage_key FROM daily_report_photos'):
        add(row[2], row[1], 'daily_report_photos', row[0])
    for row in connection.execute('SELECT id, storage_key FROM design_uploads'):
        add(row[1], '', 'design_uploads', row[0])
    for row in connection.execute('SELECT id, project_id, source_storage_key, result_storage_key, reference_keys_json FROM design_concepts'):
        add(row[2], row[1], 'design_concepts.source', row[0])
        add(row[3], row[1], 'design_concepts.result', row[0])
        try:
            for key in json.loads(row[4] or '[]'):
                add(key, row[1], 'design_concepts.reference', row[0])
        except (TypeError, ValueError):
            pass
    return refs


def safe_path(key):
    parts = PurePosixPath(key).parts
    if key.startswith('/') or not parts or any(p in ('..', '.', '') for p in parts):
        return Path('_unusual_keys') / hashlib.sha256(key.encode()).hexdigest()
    return Path(*parts)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--d1-sql', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    values = {name: os.environ[name] for name in (
        'R2_ACCOUNT_ID', 'R2_BUCKET_NAME', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY')}
    import boto3

    connection = sqlite3.connect(':memory:')
    connection.executescript(args.d1_sql.read_text(encoding='utf-8'))
    linked = references(connection)
    client = boto3.client('s3', endpoint_url=f'https://{values["R2_ACCOUNT_ID"]}.r2.cloudflarestorage.com',
        aws_access_key_id=values['R2_ACCESS_KEY_ID'],
        aws_secret_access_key=values['R2_SECRET_ACCESS_KEY'], region_name='auto')
    bucket = values['R2_BUCKET_NAME']
    objects = args.output / 'r2-objects'
    objects.mkdir(parents=True, exist_ok=True)
    manifest = args.output / 'r2-manifest.csv'
    seen = set()
    with manifest.open('w', newline='', encoding='utf-8') as stream:
        writer = csv.writer(stream)
        writer.writerow(['object_key', 'size_bytes', 'content_type', 'project_ids', 'source_records', 'local_path'])
        for page in client.get_paginator('list_objects_v2').paginate(Bucket=bucket):
            for obj in page.get('Contents', []):
                key = obj['Key']
                if key.endswith('/'):
                    continue
                metadata = client.head_object(Bucket=bucket, Key=key)
                relative = safe_path(key)
                destination = objects / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                client.download_file(bucket, key, str(destination))
                matches = linked.get(key, [])
                writer.writerow([key, obj['Size'], metadata.get('ContentType', ''),
                    ';'.join(sorted({m[0] for m in matches if m[0]})),
                    ';'.join(f'{m[1]}:{m[2]}' for m in matches), str(destination.relative_to(args.output))])
                seen.add(key)
    missing = sorted(set(linked) - seen)
    (args.output / 'missing-referenced-keys.txt').write_text('\n'.join(missing) + ('\n' if missing else ''))
    print(f'Objects downloaded: {len(seen)}. Missing referenced keys: {len(missing)}. Manifest: {manifest}')


if __name__ == '__main__':
    main()
