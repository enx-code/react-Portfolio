import React from "react";
import { Link } from "react-router-dom";
import MatrixRain from "./matrix/MatrixRain";

const Home = () => {
  return (
    <main className="home-page">
      <div className="jumbotron jumbotron-fluid home-hero" id="hero-bg">
        <MatrixRain />
        <button
          className="home-info"
          type="button"
          aria-label="Information"
          aria-describedby="home-info-tip"
        >
          i
          <span className="home-info-tip" id="home-info-tip" role="tooltip">
            you can type any where on digital rain!
          </span>
        </button>
        <div className="container home-hero-content">
          <h1 className="display-4 home-title">Create Mindset to Learn!</h1>
        </div>

        <nav className="home-contact-bar" aria-label="Social links">
          <ul className="fs-4 nav home-contact-nav">
            <li className="nav-item">
              <a
                className="nav-link"
                href="https://www.linkedin.com/in/enkhbat-baatar-521a3890"
                target="_blank"
                rel="noreferrer"
              >
                LinkedIn
              </a>
            </li>
            <li className="nav-item">
              <a
                className="nav-link"
                href="https://wa.me/447785500380"
                target="_blank"
                rel="noreferrer"
              >
                WhatsApp
              </a>
            </li>
            <li className="nav-item">
              <Link className="nav-link" to="/contact">
                Email
              </Link>
            </li>
            <li className="nav-item">
              <a
                className="nav-link"
                href="https://www.instagram.com"
                target="_blank"
                rel="noreferrer"
              >
                Instagram
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </main>
  );
};

export default Home;
