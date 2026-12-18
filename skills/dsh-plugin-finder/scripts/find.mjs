import { createFinder } from './market.mjs';

const [input, language, limit, category, extra] = process.argv.slice(2);
try {
  if (!input?.trim() || extra !== undefined) throw new Error('Usage: node find.mjs <keywords|--picks|--name=package> [en|zh] [1-10] [category]');
  const find = createFinder();
  const filter = input.startsWith('--name=') ? { name: input.slice(7) } : { query: input === '--picks' ? '' : input };
  const result = await find({ ...filter, language, category, limit: limit === undefined ? 5 : Number(limit) });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
