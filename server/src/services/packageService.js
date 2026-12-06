const prisma = require('../config/prisma');

async function listActivePackages(user) {
  const packages = await prisma.package.findMany({
    where: { isActive: true },
    orderBy: { code: 'asc' },
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      companyPackages: {
        select: { companyId: true },
      },
    },
  });

  if (user?.role === 'CONTRACTOR' && user.companyId) {
    return packages
      .filter(
        (pkg) =>
          pkg.companyPackages.length === 0 ||
          pkg.companyPackages.some((cp) => cp.companyId === user.companyId)
      )
      .map(({ companyPackages: _cp, ...rest }) => rest);
  }

  return packages.map(({ companyPackages: _cp, ...rest }) => rest);
}

module.exports = {
  listActivePackages,
};
