const API = process.env.API_URL;
if (!API) {
  throw new Error('API_URL is not defined in environment');
}
export default API as string;
