# GIFTS-4-U Supply Chain Platform

GIFTS-4-U sells personalised gifts to businesses (B2B) and consumers (B2C). An order passes through several partners before it reaches the customer: the webshop takes the order, the warehouse reserves stock, Hong Kong Novelty Goods restocks it, PRINTZ prints it and DHL delivers it.

This project connects those partners through a set of microservices and a message broker, and gives the supply chain director one place to follow every order: the **Control Tower**. When an order gets stuck (out of stock, a broken print machine, a delay in customs) the Control Tower shows it straight away, together with the partner that is responsible.

## Repository layout

| Folder | Contents |
| --- | --- |
| [products/](products/) | Analysis and design deliverables: persona, requirements, diagrams, use cases, API design, prototype and test plan. See [products/products.md](products/products.md) for the full list |
| [code/backend/](code/backend/) | The microservices and the `docker-compose.yml` that runs them. See [code/backend/README.md](code/backend/README.md) |
| [code/frontend/](code/frontend/) | The frontends (not started yet) |
| [.github/](.github/) | Issue templates and the CI workflows |

## Getting started

You need Docker. From the backend folder:

```bash
cd code/backend
docker compose up --build
```

This starts RabbitMQ and all services that have code so far. The API gateway runs on `http://localhost:3000` and the RabbitMQ management UI on `http://localhost:15672` (`guest` / `guest`). See [code/backend/README.md](code/backend/README.md) for ports, tests and linting per service.

## How we work

All work, both products and code, goes through issue, branch, pull request and review. This keeps it possible to trace what was built, why, and who signed off on it.

1. **Start with an issue.** Pick the right template under **Issues > New issue**: *User Story*, *Product Issue* or *Coding Issue*. Read [ISSUES_CREATION.md](ISSUES_CREATION.md) first: it explains how to split work into issues that fit in one pull request.
2. **Create a branch from `develop`**, named after the issue: `<type>/<issue-number>-<short-description>`.

   | Prefix | Used for |
   | --- | --- |
   | `products/` | Analysis and design deliverables |
   | `feature/` | New code or CI work |
   | `docs/` | Documentation such as READMEs |
   | `hotfix/` | Fixing a bug that is already on `develop` |

   Example: `products/227-use-case-dispatch-restock-order`.
3. **Write commit messages** as `type(#issue): description`, in the past tense, for example `docs(#234): added activity diagram description`. Types: `feat`, `fix`, `refactor`, `style`, `docs`, `test`, `chore`.
4. **Open a pull request to `develop`** with `Closes #<issue-number>` in the description, so the issue closes on merge.
5. **Get a review before merging.** Never merge your own pull request without a review, and never push straight to `develop` or `master`.

CI lints, builds and tests every service on pushes to `develop` and on pull requests, and posts the result to Discord.

## Team

| | Name | GitHub |
| --- | --- | --- |
| <img src="https://github.com/jarno-de-coninck.png" width="48" alt=""> | Jarno de Coninck | [@jarno-de-coninck](https://github.com/jarno-de-coninck) |
| <img src="https://github.com/NathanGrs00.png" width="48" alt=""> | Nathan Geers | [@NathanGrs00](https://github.com/NathanGrs00) |
| <img src="https://github.com/ellemaj.png" width="48" alt=""> | Elmar van Loenhout | [@ellemaj](https://github.com/ellemaj) |
| <img src="https://github.com/LyamJN.png" width="48" alt=""> | Lyam Noordijk | [@LyamJN](https://github.com/LyamJN) |
| <img src="https://github.com/LuukMeulmeester08.png" width="48" alt=""> | Luuk Meulmeester | [@LuukMeulmeester08](https://github.com/LuukMeulmeester08) |
| <img src="https://github.com/RenzoMoretti.png" width="48" alt=""> | Renzo Moretti | [@RenzoMoretti](https://github.com/RenzoMoretti) |

Project template by [@rimmertzelle](https://github.com/rimmertzelle).
