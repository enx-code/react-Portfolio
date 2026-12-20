import React from "react";
import { Link } from "react-router-dom";

function Project({ id, title, deployedLink, githubLink, image, linkLabel = "Deployed Site" }) {
  return (
    <div className="col-sm-6 mb-4">
      <div className="card">
        <div
          className="card-body work"
          style={{
            backgroundImage: `url(${image})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            height: "100%",
            width: "100%",
          }}
        >
          <a href={deployedLink} className="btn codeWars">
            <h4 className="card-title">{title}</h4>
            <p className="card-text">{linkLabel}</p>
          </a>
        </div>
      </div>
      <Link className="details-link" to={`/work/${id}`}>Details</Link>
    </div>
  );
}

export default Project;
