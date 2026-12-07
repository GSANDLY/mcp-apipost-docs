#!/usr/bin/env node
import { parseApipostDoc } from '../src/parser.js';

const url = process.argv[2] || 'https://docs.apipost.net/docs/detail/0123456789abcdef?target_id=fedcba9876543210';

console.log('Parsing:', url);
parseApipostDoc(url, { waitFor: 10000, includeResponseSchema: true })
  .then((result) => {
    console.log('\n=== Result ===\n');
    console.log(JSON.stringify(result, null, 2));
  })
  .catch((err) => {
    console.error('Error:', err.message);
    console.error(err.stack);
    process.exit(1);
  });
