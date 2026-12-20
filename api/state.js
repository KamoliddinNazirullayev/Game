import { checkAuth, handle } from './_lib/auth.js';
import { getState } from './_lib/state.js';

export default handle(async (req, res) => {
  checkAuth(req);
  res.status(200).json(await getState());
});
