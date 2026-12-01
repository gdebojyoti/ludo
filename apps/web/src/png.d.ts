// A PNG file imports as its URL (webpack.config.js).
declare module "*.png" {
  const url: string;
  export default url;
}
